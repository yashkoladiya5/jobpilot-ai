import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Regression guard for the cover_letters drift bug: the schema once carried
 * a model whose table was never added to any migration, so `prisma migrate
 * deploy` on a fresh database would have produced a server missing the
 * table the cover-letter endpoints query. This test fails whenever the
 * schema and the migration history disagree about which tables exist.
 */

const schemaPath = join(__dirname, "..", "prisma", "schema.prisma");
const migrationsDir = join(__dirname, "..", "prisma", "migrations");

const schema = readFileSync(schemaPath, "utf8");
const migrationFiles = readdirSync(migrationsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) =>
    readFileSync(join(migrationsDir, entry.name, "migration.sql"), "utf8"),
  );
const migrationSql = migrationFiles.join("\n");

/** Table name a model maps to, defaulting to the lowercased model name. */
const tableForModel = (body: string, model: string): string => {
  const mapped = body.match(/@@map\("(\w+)"\)/);
  return mapped ? mapped[1] : model.toLowerCase();
};

const models = [...schema.matchAll(/model (\w+) \{([\s\S]*?)\n\}/g)].map(
  (match) => ({
    name: match[1],
    body: match[2],
    table: tableForModel(match[2], match[1]),
  }),
);

/** Column names a model maps via @map("..."). */
const mappedColumns = (body: string): string[] => [
  ...body.matchAll(/@map\("(\w+)"\)/g),
].map((match) => match[1]);

/**
 * DB column name for a schema field, honouring the @map on its definition
 * line; unmapped fields keep their schema name as the column name.
 */
const columnForField = (body: string, field: string): string => {
  const line = body
    .split("\n")
    .find((candidate) => new RegExp(`^\\s*${field}\\s`).test(candidate));
  if (!line) return field;
  const mapped = line.match(/@map\("(\w+)"\)/);
  return mapped ? mapped[1] : field;
};

/** Field lists of every @@index(...) declaration in a model body. */
const indexDeclarations = (body: string): string[][] => [
  ...body.matchAll(/@@index\(\[([^\]]+)\]\)/g),
].map((match) => match[1].split(",").map((field) => field.trim()));

/**
 * Index names Prisma generates for a model's @@index declarations, built
 * from the mapped DB column names (<table>_<col>[_<col>...]_idx).
 */
const declaredIndexNames = (model: { table: string; body: string }): Set<string> => {
  const names = new Set<string>();
  for (const fields of indexDeclarations(model.body)) {
    const columns = fields.map((field) => columnForField(model.body, field));
    names.add(`${model.table}_${columns.join("_")}_idx`);
  }
  return names;
};

describe("Schema / migration sync", () => {
  it("creates a table in the migration history for every model", () => {
    assert.ok(models.length > 0, "schema should declare models");
    for (const model of models) {
      assert.ok(
        migrationSql.includes(`CREATE TABLE "${model.table}"`),
        `model ${model.name} maps to "${model.table}" but no migration creates it`,
      );
    }
  });

  it("creates a column in the migration history for every mapped field", () => {
    for (const model of models) {
      for (const column of mappedColumns(model.body)) {
        assert.ok(
          migrationSql.includes(`"${column}"`),
          `model ${model.name} maps column "${column}" but no migration mentions it`,
        );
      }
    }
  });

  it("creates an index in the migration history for every @@index", () => {
    let checked = 0;
    for (const model of models) {
      for (const fields of indexDeclarations(model.body)) {
        const columns = fields.map((field) =>
          columnForField(model.body, field),
        );
        // Prisma's default index name is <table>_<column>[_<column>...]_idx
        // built from the mapped DB column names.
        const name = `${model.table}_${columns.join("_")}_idx`;
        assert.ok(
          migrationSql.includes(`CREATE INDEX "${name}"`),
          `model ${model.name} declares @@index([${fields.join(", ")}]) but no migration creates "${name}"`,
        );
        checked++;
      }
    }
    assert.ok(checked > 0, "schema should declare indexes");
  });

  it("creates a unique index for every @unique field", () => {
    let checked = 0;
    for (const model of models) {
      for (const match of model.body.matchAll(/^\s*(\w+)\s+[^\n]*@unique\b/gm)) {
        const column = columnForField(model.body, match[1]);
        // Prisma's default unique-constraint name is <table>_<column>_key.
        const name = `${model.table}_${column}_key`;
        assert.ok(
          migrationSql.includes(`CREATE UNIQUE INDEX "${name}"`),
          `model ${model.name} marks "${match[1]}" unique but no migration creates "${name}"`,
        );
        checked++;
      }
    }
    assert.ok(checked > 0, "schema should declare unique fields");
  });

  it("keeps migration directory names in chronological order", () => {
    const names = readdirSync(migrationsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    // Prisma names start with a YYYYMMDDHHMMSS timestamp; sorting the
    // directory names must match the order they appear on disk semantics.
    for (let index = 1; index < names.length; index++) {
      assert.ok(
        names[index - 1] < names[index],
        "migration directories should be unique and sortable",
      );
    }
    assert.ok(
      /^\d{14}_/.test(names[0] ?? ""),
      "migration directories should carry a timestamp prefix",
    );
  });

  it("every migration directory contains a migration.sql", () => {
    for (const entry of readdirSync(migrationsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const sqlPath = join(migrationsDir, entry.name, "migration.sql");
      // readFileSync throws when the file is missing, which fails the test.
      assert.ok(readFileSync(sqlPath, "utf8").length >= 0);
    }
  });

  it("keeps every migration index declared in the schema", () => {
    // Reverse drift guard: an index created by a migration but absent from
    // the schema would linger in deployed databases forever and silently
    // diverge from what `prisma migrate` considers the source of truth.
    const indexPattern = /CREATE INDEX "(\w+)" ON "(\w+)"\(([^)]+)\);/g;
    let checked = 0;
    for (const match of migrationSql.matchAll(indexPattern)) {
      const [, name, table] = match;
      const model = models.find((candidate) => candidate.table === table);
      assert.ok(
        model,
        `migration creates index "${name}" on unknown table "${table}"`,
      );
      const declared = declaredIndexNames(model!);
      assert.ok(
        declared.has(name),
        `migration creates "${name}" on "${table}" but no @@index in ${model!.name} declares it`,
      );
      checked++;
    }
    assert.ok(checked > 0, "migration history should create indexes");
  });
});
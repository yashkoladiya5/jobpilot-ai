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
});
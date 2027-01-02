import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Request } from "express";
import { buildStoredFilename, resumeFileFilter } from "../src/middleware/upload";
import { ApiError } from "../src/utils/ApiError";
import { logger } from "../src/utils/logger";

const PDF_MIME = "application/pdf";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const fakeReq = {} as Request;

const runFilter = (mimetype: string, originalname: string) => {
  let accepted: unknown = undefined;
  let rejection: unknown = undefined;
  resumeFileFilter(
    fakeReq,
    { mimetype, originalname } as Express.Multer.File,
    ((err: unknown, value?: boolean) => {
      if (err) rejection = err;
      else accepted = value;
    }) as never
  );
  return { accepted, rejection };
};

describe("Upload stored filenames", () => {
  it("pairs a UUID with the sanitized extension", () => {
    const name = buildStoredFilename("My Resume.pdf");
    assert.match(name, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/);
  });

  it("never keeps path separators or unsafe characters from the client name", () => {
    const name = buildStoredFilename("../../evil.PDF");
    assert.ok(!name.includes("/") && !name.includes("\\"));
    assert.ok(name.endsWith(".pdf"));
  });

  it("bounds the stored extension length", () => {
    const name = buildStoredFilename(`resume.${"x".repeat(40)}`);
    const ext = name.slice(name.lastIndexOf("."));
    assert.ok(ext.length <= 10, `extension ${ext} exceeds the 10 char bound`);
  });

  it("lower-cases the extension so case tricks cannot slip through", () => {
    assert.ok(buildStoredFilename("resume.DoCx").endsWith(".docx"));
  });

  it("leaves dotfiles and extensionless names without an extension", () => {
    assert.match(buildStoredFilename(".pdf"), /^[0-9a-f-]{36}$/);
    assert.match(buildStoredFilename("resume"), /^[0-9a-f-]{36}$/);
  });
});

describe("Upload file filter", () => {
  it("accepts an allowlisted mime and matching extension pair", () => {
    const { accepted, rejection } = runFilter(PDF_MIME, "resume.pdf");
    assert.equal(accepted, true);
    assert.equal(rejection, undefined);
  });

  it("accepts the docx and plain-text formats", () => {
    assert.equal(runFilter(DOCX_MIME, "resume.docx").accepted, true);
    assert.equal(runFilter("text/plain", "resume.txt").accepted, true);
    assert.equal(
      runFilter("application/msword", "resume.doc").accepted,
      true
    );
  });

  it("rejects a mismatched extension with a 400 ApiError", () => {
    const { accepted, rejection } = runFilter(PDF_MIME, "payload.exe");
    assert.equal(accepted, undefined);
    assert.ok(rejection instanceof ApiError);
    assert.equal((rejection as ApiError).statusCode, 400);
  });

  it("rejects a disallowed mime type even with a matching extension", () => {
    const { rejection } = runFilter("application/x-executable", "resume.pdf");
    assert.ok(rejection instanceof ApiError);
    assert.equal((rejection as ApiError).statusCode, 400);
  });

  it("names the offending mime type in the rejection message", () => {
    const { rejection } = runFilter("image/png", "resume.png");
    assert.ok(
      (rejection as ApiError).message.includes("image/png"),
      "message should quote the rejected mime type"
    );
  });

  it("rejects files with no extension", () => {
    const { rejection } = runFilter(PDF_MIME, "resume");
    assert.ok(rejection instanceof ApiError);
  });

  it("rejects prototype-key mime values with a 400 instead of crashing", () => {
    for (const mime of ["constructor", "__proto__", "toString"]) {
      const { accepted, rejection } = runFilter(mime, "resume.pdf");
      assert.equal(accepted, undefined);
      assert.ok(rejection instanceof ApiError, `${mime} should be rejected`);
      assert.equal((rejection as ApiError).statusCode, 400);
    }
  });

  it("strips C1 control characters from logged client fields", () => {
    const logged: string[] = [];
    const warnHost = logger as unknown as { warn: (message: unknown) => unknown };
    const originalWarn = warnHost.warn;
    warnHost.warn = (message: unknown) => {
      logged.push(String(message));
      return warnHost;
    };
    try {
      runFilter("image/png\u009b31m", "evil\u009bname.pdf");
    } finally {
      warnHost.warn = originalWarn;
    }

    assert.equal(logged.length, 1);
    assert.equal(logged[0].includes("\u009b"), false);
    assert.match(logged[0], /evilname\.pdf/);
    assert.match(logged[0], /image\/png31m/);
  });

  it("strips control characters from the rejected mime type and extension in the error", () => {
    const { rejection } = runFilter("image/png\nINJECT", "resume.pd\nf");
    assert.ok(rejection instanceof ApiError);
    const message = (rejection as ApiError).message;
    assert.equal(message.includes("\n"), false);
    assert.ok(message.includes("image/pngINJECT"));
  });

  it("sanitizes hostile name, mime and extension values before logging", () => {
    const logged: string[] = [];
    const warnHost = logger as unknown as { warn: (message: unknown) => unknown };
    const originalWarn = warnHost.warn;
    warnHost.warn = (message: unknown) => {
      logged.push(String(message));
      return warnHost;
    };
    try {
      runFilter("image/png\r\nINFO forged", "evil\nname.pd\nf");
    } finally {
      warnHost.warn = originalWarn;
    }

    assert.equal(logged.length, 1);
    assert.equal(logged[0].includes("\n"), false);
    assert.equal(logged[0].includes("\r"), false);
    assert.match(logged[0], /evilname\.pdf/);
    assert.match(logged[0], /image\/pngINFO forged\) - Unauthorized format/);
    // A control-byte filename no longer fabricates a `.pdf` extension.
    assert.equal(logged[0].includes("ext"), false);
  });

  it("truncates logged client fields on code-point boundaries", () => {
    const logged: string[] = [];
    const warnHost = logger as unknown as { warn: (message: unknown) => unknown };
    const originalWarn = warnHost.warn;
    warnHost.warn = (message: unknown) => {
      logged.push(String(message));
      return warnHost;
    };
    try {
      // 1 ASCII char + 120 emoji exceeds the 120-code-point bound; a UTF-16
      // slice would split the 60th emoji and leave a lone surrogate.
      runFilter("image/png", `a${"😀".repeat(120)}.pdf`);
    } finally {
      warnHost.warn = originalWarn;
    }

    assert.equal(logged.length, 1);
    assert.match(logged[0], new RegExp(`a${"😀".repeat(119)} \\(image\\/png, ext \\.pdf\\)`));
    assert.equal(/[\uD800-\uDFFF](?![\uDC00-\uDFFF])/.test(logged[0].replace(/😀/g, "")), false);
  });
});
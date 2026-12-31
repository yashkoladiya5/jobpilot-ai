import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AuthService } from "../src/services/auth.service";
import { ApiError } from "../src/utils/ApiError";

const service = new AuthService();

const expectBadRequest = async (run: () => Promise<unknown>) => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    return true;
  });
};

describe("AuthService.verifyEmailDomain normalization", () => {
  it("trims and lowercases the address before matching disposable domains", async () => {
    const result = await service.verifyEmailDomain("  User@TempMail.COM  ");

    assert.equal(result.email, "user@tempmail.com");
    assert.equal(result.domain, "tempmail.com");
    assert.equal(result.isDisposable, true);
    assert.equal(result.isValid, false);
  });

  it("returns the normalized address for a regular domain", async () => {
    const result = await service.verifyEmailDomain("  Ada+Lovelace@Example.COM ");

    assert.equal(result.email, "ada+lovelace@example.com");
    assert.equal(result.domain, "example.com");
    assert.equal(result.isDisposable, false);
    assert.equal(result.isValid, true);
  });

  it("rejects non-string and control-bearing inputs with a 400 instead of crashing", async () => {
    for (const value of [42, null, undefined, { email: "a@b.com" }]) {
      await expectBadRequest(() =>
        service.verifyEmailDomain(value as unknown as string),
      );
    }

    await expectBadRequest(() => service.verifyEmailDomain("a@b.com\u0000"));
    await expectBadRequest(() => service.verifyEmailDomain("a@b\n.com"));
    await expectBadRequest(() => service.verifyEmailDomain("a@b@c.com"));
  });

  it("rejects internal whitespace and domains without a dotted suffix", async () => {
    await expectBadRequest(() => service.verifyEmailDomain("a b@example.com"));
    await expectBadRequest(() => service.verifyEmailDomain("user@example .com"));
    await expectBadRequest(() => service.verifyEmailDomain("user@localhost"));
    await expectBadRequest(() => service.verifyEmailDomain(`${"a".repeat(250)}@example.com`));
  });
});

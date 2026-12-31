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

describe("AuthService password helper input guards", () => {
  it("rejects non-string and empty values in checkPasswordStrength", async () => {
    for (const value of [null, undefined, 123, { password: "Password123!" }, ""]) {
      await expectBadRequest(() =>
        service.checkPasswordStrength(value as unknown as string),
      );
    }
  });

  it("scores boundary-length passwords without accepting non-strings", async () => {
    const eleven = await service.checkPasswordStrength("Abcdefgh1!x");
    const twelve = await service.checkPasswordStrength("Abcdefgh1!xy");

    assert.equal(twelve.score, eleven.score + 10);
    assert.equal(twelve.strength, "Strong");

    const weak = await service.checkPasswordStrength("abcdefg");
    assert.equal(weak.strength, "Weak");
    assert.equal(weak.isValid, false);
    assert.ok(weak.suggestions.includes("Include at least one uppercase letter."));
  });

  it("rejects non-string and empty values in checkPasswordBreach before waiting", async () => {
    for (const value of [null, undefined, 123, { password: "x" }, ""]) {
      await expectBadRequest(() =>
        service.checkPasswordBreach(value as unknown as string),
      );
    }
  });

  it("flags short and common passwords as breached and passes unique ones", async () => {
    const shortResult = await service.checkPasswordBreach("Ab1!");
    assert.equal(shortResult.breached, true);
    assert.ok(shortResult.occurrences >= 1);

    const commonResult = await service.checkPasswordBreach("MyPassword123!");
    assert.equal(commonResult.breached, true);

    const safeResult = await service.checkPasswordBreach("Tr0ub4dor&3x-quartz");
    assert.equal(safeResult.breached, false);
    assert.equal(safeResult.occurrences, 0);
    assert.match(safeResult.recommendation, /not found/i);
  });
});

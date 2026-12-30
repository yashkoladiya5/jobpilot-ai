import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";
import { ApiError } from "../src/utils/ApiError";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;
const originalUpdate = userDelegate.update;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
  userDelegate.update = originalUpdate;
});

describe("AuthService.checkPasswordStrength", () => {
  it("rejects a missing password", async () => {
    const service = new AuthService();
    await assert.rejects(
      () => service.checkPasswordStrength(""),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      },
    );
  });

  it("scores a fully compliant password as strong", async () => {
    const service = new AuthService();
    const result = await service.checkPasswordStrength("Password123!");

    // 20 length + 10 long-length + 20 upper + 20 lower + 15 digit + 15 special
    assert.equal(result.score, 100);
    assert.equal(result.strength, "Strong");
    assert.equal(result.isValid, true);
    assert.deepEqual(result.suggestions, []);
  });

  it("classifies a mixed-case 8-character password as moderate", async () => {
    const service = new AuthService();
    // 20 length + 20 upper + 20 lower + 15 digit = 75, no special char.
    const result = await service.checkPasswordStrength("Abcdefg1");

    assert.equal(result.score, 75);
    assert.equal(result.strength, "Moderate");
    assert.equal(result.isValid, true);
    assert.ok(result.suggestions.some((s) => s.includes("special character")));
  });

  it("scores a short lowercase password as weak with guidance", async () => {
    const service = new AuthService();
    const result = await service.checkPasswordStrength("abc");

    // Only the lowercase check passes.
    assert.equal(result.score, 20);
    assert.equal(result.strength, "Weak");
    assert.equal(result.isValid, false);
    const joined = result.suggestions.join(" ");
    assert.match(joined, /length/i);
    assert.match(joined, /uppercase/i);
    assert.match(joined, /number/i);
    assert.match(joined, /special character/i);
  });

  it("awards the long-password bonus at twelve characters", async () => {
    const service = new AuthService();
    const eleven = await service.checkPasswordStrength("Abcdefgh1!x");
    const twelve = await service.checkPasswordStrength("Abcdefgh1!xy");

    // Same character classes; the twelve-character version earns +10.
    assert.equal(twelve.score, eleven.score + 10);
    assert.equal(twelve.strength, "Strong");
  });
});
describe("AuthService.updatePassword policy enforcement", () => {
  const mockUser = () => {
    userDelegate.findUnique = async () => ({
      id: "user-1",
      email: "user@example.com",
      passwordHash: bcrypt.hashSync("OldPass123!", 4),
    });
  };

  const expectBadRequest = async (run: () => Promise<unknown>) => {
    await assert.rejects(run, (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.statusCode, 400);
      return true;
    });
  };

  it("applies the registration strength policy to password changes", async () => {
    mockUser();
    let updates = 0;
    userDelegate.update = async () => {
      updates += 1;
      return { id: "user-1" };
    };

    const service = new AuthService();
    const weakPasswords = [
      "short1!",
      "A".repeat(129),
      " Abcdefg1!",
      "Abcdefg1! ",
      "12345678!",
      "Abcdefgh!",
      "Abcdefgh1",
      "Abcdefg1!\u0000",
      "Abcdefg1!\n",
      null as unknown as string,
    ];
    for (const password of weakPasswords) {
      await expectBadRequest(() =>
        service.updatePassword("user-1", "OldPass123!", password),
      );
    }
    assert.equal(updates, 0);

    const result = await service.updatePassword(
      "user-1",
      "OldPass123!",
      "ValidPass123!",
    );
    assert.deepEqual(result, { success: true });
    assert.equal(updates, 1);
  });

  it("rejects non-string password arguments before hashing", async () => {
    mockUser();
    const service = new AuthService();
    await expectBadRequest(() =>
      service.updatePassword(
        "user-1",
        null as unknown as string,
        "ValidPass123!",
      ),
    );
  });
});

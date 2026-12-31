import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  adminReasonSchema,
  adminTargetUserSchema,
  changePasswordSchema,
  emailAliasSchema,
  loginSchema,
  passwordSchema,
  registerSchema,
  smsTwoFactorSchema,
  updateEmailSchema,
  updateNameSchema,
} from "../src/validators/auth.validator";

describe("Auth validator boundary coverage", () => {
  it("bounds email length and normalizes case and surrounding whitespace", () => {
    const base = { password: "Password123!", name: "Alex Smith" };

    assert.equal(
      registerSchema.safeParse({
        body: { ...base, email: "  Alex@Example.COM " },
      }).success,
      true,
    );

    const longLocal = "a".repeat(243);
    const maxEmail = `${longLocal}@example.com`;
    assert.equal(maxEmail.length, 255);
    assert.equal(
      registerSchema.safeParse({ body: { ...base, email: maxEmail } }).success,
      false,
    );
    assert.equal(
      loginSchema.safeParse({
        body: { email: "user@example.com", password: "x".repeat(128) },
      }).success,
      true,
    );
    assert.equal(
      loginSchema.safeParse({
        body: { email: "user@example.com", password: "x".repeat(129) },
      }).success,
      false,
    );
  });

  it("rejects control characters inside emails after normalization", () => {
    const base = { password: "Password123!", name: "Alex Smith" };
    for (const email of ["a\u0000@example.com", "a@exam\u007fple.com"]) {
      assert.equal(
        registerSchema.safeParse({ body: { ...base, email } }).success,
        false,
      );
      assert.equal(
        updateEmailSchema.safeParse({ body: { newEmail: email } }).success,
        false,
      );
      assert.equal(
        emailAliasSchema.safeParse({ body: { aliasEmail: email } }).success,
        false,
      );
    }
  });

  it("enforces name and password length boundaries", () => {
    const base = { email: "alex@example.com", password: "Password123!" };

    assert.equal(
      registerSchema.safeParse({ body: { ...base, name: "Al" } }).success,
      true,
    );
    assert.equal(
      registerSchema.safeParse({ body: { ...base, name: "A".repeat(80) } }).success,
      true,
    );
    assert.equal(
      registerSchema.safeParse({ body: { ...base, name: "A".repeat(81) } }).success,
      false,
    );
    assert.equal(
      registerSchema.safeParse({
        body: { ...base, name: "Renée O'Connor-Smith" },
      }).success,
      true,
    );
    assert.equal(
      registerSchema.safeParse({ body: { ...base, name: "Alex 123" } }).success,
      false,
    );

    assert.equal(
      passwordSchema.safeParse("A1!".padEnd(128, "a")).success,
      true,
    );
    assert.equal(
      passwordSchema.safeParse("A1!".padEnd(129, "a")).success,
      false,
    );
    assert.equal(updateNameSchema.safeParse({ body: { newName: "  Al  " } }).success, true);
  });

  it("rejects reusing the current password in changePasswordSchema", () => {
    const result = changePasswordSchema.safeParse({
      body: {
        oldPassword: "OldPassword1!",
        newPassword: "OldPassword1!",
      },
    });
    assert.equal(result.success, false);
    if (!result.success) {
      assert.equal(result.error.issues[0].path.join("."), "body.newPassword");
      assert.match(result.error.issues[0].message, /must be different/);
    }
  });

  it("validates admin reasons and target user identifiers", () => {
    assert.equal(
      adminReasonSchema.safeParse({ body: { reason: "  Abuse report  " } }).success,
      true,
    );
    assert.equal(
      adminReasonSchema.safeParse({ body: { reason: "r".repeat(501) } }).success,
      false,
    );
    assert.equal(
      adminReasonSchema.safeParse({ body: { reason: "bad\u0000reason" } }).success,
      false,
    );
    assert.equal(
      adminTargetUserSchema.safeParse({ body: { targetUserId: " user-1 " } }).success,
      true,
    );
    assert.equal(
      adminTargetUserSchema.safeParse({ body: { targetUserId: "../other" } }).success,
      false,
    );
  });

  it("keeps SMS phone validation aligned across formatting and digit bounds", () => {
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "  +49 (30) 123-4567 " } })
        .success,
      true,
    );
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "+1234567" } }).success,
      false,
    );
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "1234567890123456" } }).success,
      false,
    );
  });
});

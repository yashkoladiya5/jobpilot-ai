import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  changePasswordSchema,
  emailAliasSchema,
  loginSchema,
  passwordCheckSchema,
  registerSchema,
  updateEmailSchema,
} from "../src/validators/auth.validator";

describe("Auth Validators Unit Tests", () => {
  it("registerSchema validates correct payload", () => {
    const valid = {
      body: {
        email: "alex@example.com",
        password: "Password123!",
        name: "Alex Smith",
      },
    };
    const result = registerSchema.safeParse(valid);
    assert.equal(result.success, true);
  });

  it("registerSchema rejects invalid email or weak password/name", () => {
    const invalidEmail = {
      body: {
        email: "not-an-email",
        password: "Password123!",
        name: "Alex",
      },
    };
    assert.equal(registerSchema.safeParse(invalidEmail).success, false);

    const shortPassword = {
      body: {
        email: "alex@example.com",
        password: "short",
        name: "Alex",
      },
    };
    assert.equal(registerSchema.safeParse(shortPassword).success, false);

    const missingSpecialChar = {
      body: {
        email: "alex@example.com",
        password: "Password1234",
        name: "Alex",
      },
    };
    assert.equal(registerSchema.safeParse(missingSpecialChar).success, false);

    const shortName = {
      body: {
        email: "alex@example.com",
        password: "Password123!",
        name: "A",
      },
    };
    assert.equal(registerSchema.safeParse(shortName).success, false);
  });

  it("loginSchema validates login with valid email and password", () => {
    const valid = {
      body: {
        email: "user@example.com",
        password: "any-password",
      },
    };
    assert.equal(loginSchema.safeParse(valid).success, true);
  });

  it("loginSchema fails when email is invalid or password empty", () => {
    const emptyPassword = {
      body: {
        email: "user@example.com",
        password: "",
      },
    };
    assert.equal(loginSchema.safeParse(emptyPassword).success, false);
  });

  it("changePasswordSchema requires the oldPassword field and a strong new password", () => {
    const valid = {
      body: {
        oldPassword: "OldPassword1!",
        newPassword: "NewPassword2!",
      },
    };
    assert.equal(changePasswordSchema.safeParse(valid).success, true);

    const missingOld = {
      body: {
        currentPassword: "OldPassword1!",
        newPassword: "NewPassword2!",
      },
    };
    assert.equal(changePasswordSchema.safeParse(missingOld).success, false);

    const weakNew = {
      body: {
        oldPassword: "OldPassword1!",
        newPassword: "weakpass",
      },
    };
    assert.equal(changePasswordSchema.safeParse(weakNew).success, false);
  });

  it("updateEmailSchema normalizes case and whitespace", () => {
    const parsed = updateEmailSchema.safeParse({
      body: { newEmail: "  Alex@Example.COM " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.newEmail, "alex@example.com");
    }
  });
});

describe("Auth Utility Validators", () => {
  it("passwordCheckSchema requires a bounded password", () => {
    assert.equal(
      passwordCheckSchema.safeParse({ body: { password: "secret" } }).success,
      true
    );
    assert.equal(
      passwordCheckSchema.safeParse({ body: { password: "" } }).success,
      false
    );
    assert.equal(
      passwordCheckSchema.safeParse({ body: { password: "x".repeat(1025) } })
        .success,
      false
    );
  });

  it("emailAliasSchema normalizes and validates alias emails", () => {
    const parsed = emailAliasSchema.safeParse({
      body: { aliasEmail: "  Work+Jobs@Example.COM " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.aliasEmail, "work+jobs@example.com");
    }

    assert.equal(
      emailAliasSchema.safeParse({ body: { aliasEmail: "not-an-email" } })
        .success,
      false
    );
  });
});

describe("Password whitespace rule", () => {
  it("registerSchema rejects passwords with leading or trailing spaces", () => {
    const base = { email: "alex@example.com", name: "Alex Smith" };
    assert.equal(
      registerSchema.safeParse({ body: { ...base, password: " Password123!" } }).success,
      false,
    );
    assert.equal(
      registerSchema.safeParse({ body: { ...base, password: "Password123! " } }).success,
      false,
    );
    assert.equal(
      registerSchema.safeParse({ body: { ...base, password: "Password123!" } }).success,
      true,
    );
  });
});

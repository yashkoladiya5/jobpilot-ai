import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  changePasswordSchema,
  emailAliasSchema,
  idleSessionsSchema,
  loginSchema,
  passwordCheckSchema,
  passwordlessInitiateSchema,
  registerSchema,
  smsTwoFactorSchema,
  toggleTwoFactorSchema,
  updateEmailSchema,
  verifyMfaSchema,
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

  it("registerSchema rejects control separators inside passwords and names", () => {
    const base = { email: "alex@example.com", password: "Password123!", name: "Alex Smith" };
    for (const password of ["Pass\nword123!", "Pass\tword123!", "Pass\rword123!"]) {
      assert.equal(
        registerSchema.safeParse({ body: { ...base, password } }).success,
        false,
        `${JSON.stringify(password)} should be rejected`,
      );
    }
    for (const name of ["Alex\nSmith", "Alex\tSmith", "Alex\rSmith"]) {
      assert.equal(
        registerSchema.safeParse({ body: { ...base, name } }).success,
        false,
        `${JSON.stringify(name)} should be rejected`,
      );
    }
  });
});

describe("MFA and session body validators", () => {
  it("verifyMfaSchema accepts exactly six digits and rejects everything else", () => {
    assert.equal(
      verifyMfaSchema.safeParse({ body: { code: "123456" } }).success,
      true,
    );
    // Short, long, and non-numeric codes never reach the TOTP layer.
    assert.equal(
      verifyMfaSchema.safeParse({ body: { code: "12345" } }).success,
      false,
    );
    assert.equal(
      verifyMfaSchema.safeParse({ body: { code: "1234567" } }).success,
      false,
    );
    assert.equal(
      verifyMfaSchema.safeParse({ body: { code: "abcdef" } }).success,
      false,
    );
    assert.equal(
      verifyMfaSchema.safeParse({ body: { code: 123456 } }).success,
      false,
    );
  });

  it("smsTwoFactorSchema accepts international formats and rejects junk", () => {
    for (const phone of ["+1 555 123 4567", "(555) 123-4567", "5551234567", "050.123.4567"]) {
      assert.equal(
        smsTwoFactorSchema.safeParse({ body: { phoneNumber: phone } }).success,
        true,
        `${phone} should be accepted`,
      );
    }
    // Too short, too long, and character sets that are never phone numbers.
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "12345" } }).success,
      false,
    );
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "1".repeat(21) } }).success,
      false,
    );
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "call me maybe" } }).success,
      false,
    );
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "+49 30 123456\x00" } }).success,
      false,
    );
    // Punctuation-only strings and digitless/oversized digit runs are not phone numbers.
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "----------" } }).success,
      false,
    );
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "1".repeat(16) } }).success,
      false,
    );
    assert.equal(
      smsTwoFactorSchema.safeParse({ body: { phoneNumber: "12-34" } }).success,
      false,
    );
  });

  it("toggleTwoFactorSchema requires a real boolean", () => {
    assert.equal(
      toggleTwoFactorSchema.safeParse({ body: { enable: true } }).success,
      true,
    );
    assert.equal(
      toggleTwoFactorSchema.safeParse({ body: { enable: "true" } }).success,
      false,
    );
    assert.equal(
      toggleTwoFactorSchema.safeParse({ body: {} }).success,
      false,
    );
  });

  it("idleSessionsSchema bounds the threshold to whole minutes within a year", () => {
    // Absent keeps the service default.
    assert.equal(idleSessionsSchema.safeParse({ body: {} }).success, true);
    assert.equal(
      idleSessionsSchema.safeParse({ body: { idleThresholdMinutes: "30" } }).success,
      true,
    );
    const parsed = idleSessionsSchema.safeParse({
      body: { idleThresholdMinutes: "30" },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.idleThresholdMinutes, 30);
    }
    // Zero, negative, fractional, and beyond-one-year values are rejected.
    assert.equal(
      idleSessionsSchema.safeParse({ body: { idleThresholdMinutes: 0 } }).success,
      false,
    );
    assert.equal(
      idleSessionsSchema.safeParse({ body: { idleThresholdMinutes: -5 } }).success,
      false,
    );
    assert.equal(
      idleSessionsSchema.safeParse({ body: { idleThresholdMinutes: 30.5 } }).success,
      false,
    );
    assert.equal(
      idleSessionsSchema.safeParse({ body: { idleThresholdMinutes: 525601 } }).success,
      false,
    );
    // Non-scalar and boolean values must not be coerced into a minute count.
    assert.equal(
      idleSessionsSchema.safeParse({ body: { idleThresholdMinutes: true } }).success,
      false,
    );
    assert.equal(
      idleSessionsSchema.safeParse({ body: { idleThresholdMinutes: ["30"] } }).success,
      false,
    );
    assert.equal(
      idleSessionsSchema.safeParse({ body: { idleThresholdMinutes: null } }).success,
      false,
    );
    const trimmed = idleSessionsSchema.safeParse({
      body: { idleThresholdMinutes: " 45 " },
    });
    assert.equal(trimmed.success, true);
    if (trimmed.success) assert.equal(trimmed.data.body.idleThresholdMinutes, 45);
  });

  it("passwordlessInitiateSchema normalizes the email like registration", () => {
    const parsed = passwordlessInitiateSchema.safeParse({
      body: { email: "  User@Example.COM " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.email, "user@example.com");
    }
    assert.equal(
      passwordlessInitiateSchema.safeParse({ body: { email: "not-an-email" } }).success,
      false,
    );
    assert.equal(
      passwordlessInitiateSchema.safeParse({ body: {} }).success,
      false,
    );
  });
});

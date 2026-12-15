import { z } from "zod";

/**
 * Zod validation schemas for authentication endpoints.
 * Ensures incoming requests conform to required data types and constraints.
 */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]*$/u;
const EMAIL_MAX = 254;
const PASSWORD_MAX = 128;

const hasControlChars = (value: string): boolean => CONTROL_CHARS.test(value);

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname.length > 0 &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
};

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(EMAIL_MAX, `Email must not exceed ${EMAIL_MAX} characters`)
  .email("A valid email is required")
  .refine((value) => !hasControlChars(value), "Email contains invalid characters");

const nameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(80, "Name must not exceed 80 characters")
  .refine((value) => NAME_PATTERN.test(value), "Name contains invalid characters");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(PASSWORD_MAX, `Password must not exceed ${PASSWORD_MAX} characters`)
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(/[!@#$%^&*(),.?":{}|<>[\]\\\/~`_+\-=|;]/, "Password must contain at least one special character")
  .refine((value) => !hasControlChars(value), "Password contains invalid characters");

/** Schema for validating user registration payloads. */
export const registerSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: passwordSchema,
    name: nameSchema,
  }),
});

/** Schema for validating user login payloads. */
export const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z
      .string()
      .min(1, "Password is required")
      .max(PASSWORD_MAX, `Password must not exceed ${PASSWORD_MAX} characters`),
  }),
});

/** Schema for requesting a password-reset email. */
export const forgotPasswordSchema = z.object({
  body: z.object({
    email: emailSchema,
  }),
});

/** Schema for completing a password reset with a token. */
export const resetPasswordSchema = z.object({
  body: z.object({
    token: z
      .string()
      .trim()
      .min(10, "Reset token is required")
      .max(512, "Reset token is invalid")
      .refine((value) => !hasControlChars(value), "Reset token contains invalid characters"),
    password: passwordSchema,
  }),
});

/** Schema for changing a password while authenticated. */
export const changePasswordSchema = z
  .object({
    body: z.object({
      oldPassword: z
        .string()
        .min(1, "Current password is required")
        .max(PASSWORD_MAX, `Password must not exceed ${PASSWORD_MAX} characters`),
      newPassword: passwordSchema,
    }),
  })
  .refine((value) => value.body.newPassword !== value.body.oldPassword, {
    message: "New password must be different from the current password",
    path: ["body", "newPassword"],
  });

/** Schema for changing the account email; normalized like registration. */
export const updateEmailSchema = z.object({
  body: z.object({
    newEmail: emailSchema,
  }),
});

/** Schema for renaming the account owner. */
export const updateNameSchema = z.object({
  body: z.object({
    newName: nameSchema,
  }),
});

/** Schema for updating profile details. */
export const updateProfileSchema = z.object({
  body: z
    .object({
      name: z.preprocess(emptyToUndefined, nameSchema.optional()),
      bio: z.preprocess(
        emptyToUndefined,
        z
          .string()
          .trim()
          .max(500, "Bio must not exceed 500 characters")
          .refine((value) => !hasControlChars(value), "Bio contains invalid characters")
          .optional(),
      ),
      profilePictureUrl: z.preprocess(
        emptyToUndefined,
        z
          .string()
          .trim()
          .max(2048, "Profile picture URL must not exceed 2048 characters")
          .refine((value) => !hasControlChars(value), "Profile picture URL contains invalid characters")
          .refine(isHttpUrl, "Profile picture URL must be a valid http:// or https:// URL")
          .optional(),
      ),
    })
    .refine((body) => Object.values(body).some((value) => value !== undefined), {
      message: "At least one profile field must be provided",
    }),
});

/** Schema for exchanging a refresh token for a new access token. */
export const refreshTokenSchema = z.object({
  body: z.object({
    refreshToken: z
      .string()
      .trim()
      .min(10, "Refresh token is required")
      .max(4096, "Refresh token is invalid")
      .refine((value) => !hasControlChars(value), "Refresh token contains invalid characters"),
  }),
});

/**
 * Bounded route-id schemas shared by session, device, and admin endpoints.
 * Registering them through `router.param` keeps every dynamic auth route from
 * passing blank or oversized ids into Prisma lookups.
 */
const routeId = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(64, `${label} is invalid.`)
    .regex(ID_PATTERN, `${label} is invalid.`);

export const sessionIdParamSchema = z.object({
  params: z.object({ sessionId: routeId("Session ID") }),
});

export const deviceIdParamSchema = z.object({
  params: z.object({ deviceId: routeId("Device ID") }),
});

export const targetUserIdParamSchema = z.object({
  params: z.object({ targetUserId: routeId("User ID") }),
});

/** Shared body schema for administrator actions that require a reason. */
export const adminReasonSchema = z.object({
  body: z.object({
    reason: z
      .string()
      .trim()
      .min(1, "A reason is required for this action.")
      .max(500, "Reason must not exceed 500 characters")
      .refine((value) => !hasControlChars(value), "Reason contains invalid characters"),
  }),
});

/** Body schema for admin actions that target another account. */
export const adminTargetUserSchema = z.object({
  body: z.object({
    targetUserId: routeId("targetUserId"),
  }),
});

/** Body schema for password strength and breach utility endpoints. */
export const passwordCheckSchema = z.object({
  body: z.object({
    password: z
      .string()
      .min(1, "Password is required")
      .max(1024, "Password must not exceed 1024 characters"),
  }),
});

/** Body schema for adding or removing an email alias. */
export const emailAliasSchema = z.object({
  body: z.object({
    aliasEmail: emailSchema,
  }),
});

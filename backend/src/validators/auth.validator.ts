import { z } from "zod";

/**
 * Zod validation schemas for authentication endpoints.
 * Ensures incoming requests conform to required data types and constraints.
 */

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must not exceed 128 characters")
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(/[!@#$%^&*(),.?":{}|<>[\]\\\/~`_+\-=|;]/, "Password must contain at least one special character");

/** Schema for validating user registration payloads. */
export const registerSchema = z.object({
  body: z.object({
    email: z.string().trim().toLowerCase().email("A valid email is required"),
    password: passwordSchema,
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(80, "Name must not exceed 80 characters"),
  }),
});

/** Schema for validating user login payloads. */
export const loginSchema = z.object({
  body: z.object({
    email: z.string().trim().toLowerCase().email("A valid email is required"),
    password: z.string().min(1, "Password is required"),
  }),
});

/** Schema for requesting a password-reset email. */
export const forgotPasswordSchema = z.object({
  body: z.object({
    email: z.string().trim().toLowerCase().email("A valid email is required"),
  }),
});

/** Schema for completing a password reset with a token. */
export const resetPasswordSchema = z.object({
  body: z.object({
    token: z.string().trim().min(10, "Reset token is required"),
    password: passwordSchema,
  }),
});

/** Schema for changing a password while authenticated. */
export const changePasswordSchema = z.object({
  body: z.object({
    oldPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordSchema,
  }),
});

/** Schema for changing the account email; normalized like registration. */
export const updateEmailSchema = z.object({
  body: z.object({
    newEmail: z.string().trim().toLowerCase().email("A valid email is required"),
  }),
});

/** Schema for renaming the account owner. */
export const updateNameSchema = z.object({
  body: z.object({
    newName: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(80, "Name must not exceed 80 characters"),
  }),
});

/** Schema for updating profile details. */
export const updateProfileSchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(80, "Name must not exceed 80 characters")
      .optional(),
    bio: z
      .string()
      .trim()
      .max(500, "Bio must not exceed 500 characters")
      .optional()
      .transform((value) => (value === "" ? undefined : value)),
    profilePictureUrl: z
      .string()
      .trim()
      .url("Profile picture must be a valid URL")
      .refine(
        (value) => /^https?:\/\//i.test(value),
        "Profile picture URL must start with http:// or https://",
      )
      .optional(),
  }),
});

/** Schema for exchanging a refresh token for a new access token. */
export const refreshTokenSchema = z.object({
  body: z.object({
    refreshToken: z.string().trim().min(10, "Refresh token is required"),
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
    .max(64, `${label} is invalid.`);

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
      .max(500, "Reason must not exceed 500 characters"),
  }),
});

/** Body schema for admin actions that target another account. */
export const adminTargetUserSchema = z.object({
  body: z.object({
    targetUserId: z
      .string()
      .trim()
      .min(1, "targetUserId is required")
      .max(64, "targetUserId is invalid"),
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
    aliasEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email("A valid alias email is required")
      .max(254, "Alias email is too long"),
  }),
});

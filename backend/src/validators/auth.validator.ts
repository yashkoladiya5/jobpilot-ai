import { z } from "zod";
import {
  ID_PATTERN,
  boundedText,
  emptyToUndefined,
  hasControlChars,
} from "./shared";

/**
 * Zod validation schemas for authentication endpoints.
 * Ensures incoming requests conform to required data types and constraints.
 */
const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]*$/u;
const EMAIL_MAX = 254;
const PASSWORD_MAX = 128;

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
  .refine((value) => NAME_PATTERN.test(value), "Name contains invalid characters")
  .refine((value) => !/[\r\n\t]/.test(value), "Name contains invalid characters");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(PASSWORD_MAX, `Password must not exceed ${PASSWORD_MAX} characters`)
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(/[!@#$%^&*(),.?":{}|<>[\]\\\/~`_+\-=|;]/, "Password must contain at least one special character")
  .refine((value) => !hasControlChars(value), "Password contains invalid characters")
  .refine((value) => !/[\r\n\t]/.test(value), "Password contains invalid characters")
  .refine((value) => value === value.trim(), "Password must not start or end with spaces");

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

const isSafeDeviceId = (value: string): boolean =>
  !/[\u0000-\u001f\u007f-\u009f]/.test(value) &&
  !/\s/.test(value) &&
  !/[\/\\]/.test(value) &&
  !value.includes("..");

const devicePathId = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(64, `${label} is invalid.`)
    .refine(isSafeDeviceId, `${label} is invalid.`);

export const sessionIdParamSchema = z.object({
  params: z.object({ sessionId: routeId("Session ID") }),
});

export const deviceIdParamSchema = z.object({
  params: z.object({ deviceId: devicePathId("Device ID") }),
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

/**
 * Bounded identifier that keeps the routeId length cap and control-character
 * guard but allows characters beyond the URL-safe id whitelist: device ids are
 * opaque client values (hashes, uuids with punctuation). Path separators and
 * traversal sequences are still rejected because the rename route passes the
 * same id in a path segment.
 */
const boundedDeviceId = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(64, `${label} is invalid`)
    .refine(
      (value) => !hasControlChars(value) && isSafeDeviceId(value),
      `${label} contains invalid characters`,
    );

const optionalDeviceName = () =>
  z.preprocess(
    emptyToUndefined,
    boundedText("Device name", 120).optional(),
  );

/** Validates POST /auth/device. */
export const registerDeviceSchema = z.object({
  body: z.object({
    fingerprint: z
      .string()
      .trim()
      .min(1, "A device fingerprint is required")
      .max(256, "Device fingerprint must not exceed 256 characters")
      .refine(
        (value) =>
          !hasControlChars(value) &&
          !/[\u0000-\u001f\u007f-\u009f]/.test(value) &&
          !/\s/.test(value),
        "Device fingerprint contains invalid characters",
      ),
    deviceName: optionalDeviceName(),
  }),
});

/** Validates POST /auth/device/trust. */
export const trustDeviceSchema = z.object({
  body: z.object({
    deviceId: boundedDeviceId("Device ID"),
    deviceName: optionalDeviceName(),
  }),
});

/** Validates PATCH /auth/device/:deviceId/rename. */
export const renameDeviceSchema = z.object({
  body: z.object({
    newName: boundedText("New name", 80),
  }),
});

/** Validates POST /auth/device/location. */
export const deviceLocationSchema = z.object({
  body: z.object({
    deviceId: boundedDeviceId("Device ID"),
    locationData: z.object({
      lat: z
        .number()
        .finite("Latitude must be a finite number")
        .min(-90, "Latitude must be between -90 and 90")
        .max(90, "Latitude must be between -90 and 90"),
      lng: z
        .number()
        .finite("Longitude must be a finite number")
        .min(-180, "Longitude must be between -180 and 180")
        .max(180, "Longitude must be between -180 and 180"),
      name: boundedText("Location name", 120),
    }),
  }),
});

/** Validates POST /auth/mfa/verify: a six-digit TOTP code. */
export const verifyMfaSchema = z.object({
  body: z.object({
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "A 6-digit verification code is required"),
  }),
});

/**
 * Validates POST /auth/mfa/sms/initiate. Phone numbers accept the common
 * international formats (+, digits, spaces, dashes, parentheses, dots) so a
 * malformed or oversized value never reaches the SMS service layer.
 */
export const smsTwoFactorSchema = z.object({
  body: z.object({
    phoneNumber: z
      .string()
      .trim()
      .min(10, "Phone number must be at least 10 characters")
      .max(20, "Phone number must not exceed 20 characters")
      .regex(
        /^\+?[0-9 ()\-.]+$/,
        "Phone number contains invalid characters",
      )
      .refine((value) => {
        const digits = (value.match(/\d/g) ?? []).length;
        return digits >= 7 && digits <= 15;
      }, "Phone number must contain between 7 and 15 digits"),
  }),
});

/** Validates PATCH /auth/mfa/toggle. */
export const toggleTwoFactorSchema = z.object({
  body: z.object({
    enable: z.boolean({
      required_error: "A boolean 'enable' value is required",
      invalid_type_error: "A boolean 'enable' value is required",
    }),
  }),
});

/**
 * Validates DELETE /auth/sessions/idle. The threshold is a whole number of
 * minutes capped at one year; an absent value keeps the service default.
 */
const idleThresholdInput = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (typeof value === "number") return value;
    if (typeof value === "string") {
      const trimmed = value.trim();
      return trimmed === "" ? undefined : trimmed;
    }
    return Number.NaN;
  },
  z.coerce
    .number()
    .int("idleThresholdMinutes must be a whole number of minutes")
    .min(1, "idleThresholdMinutes must be a positive number")
    .max(525600, "idleThresholdMinutes must not exceed 525600")
    .optional(),
);

export const idleSessionsSchema = z.object({
  body: z.object({
    idleThresholdMinutes: idleThresholdInput,
  }),
});

/** Validates POST /auth/passwordless/initiate and POST /auth/verify-domain. */
export const passwordlessInitiateSchema = z.object({
  body: z.object({
    email: emailSchema,
  }),
});

import { z } from "zod";

/**
 * Zod validation schemas for authentication endpoints.
 * Ensures incoming requests conform to required data types and constraints.
 */

const passwordSchema = z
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

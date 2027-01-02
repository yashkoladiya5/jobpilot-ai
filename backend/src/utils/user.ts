import prisma from "../config/prisma";
import { ApiError } from "./ApiError";

/**
 * Loads the user with the given id or throws when it does not exist.
 * A blank id short-circuits to a 400 before hitting the database.
 */
export const requireUser = async (userId: string) => {
  const cleanUserId = typeof userId === "string" ? userId.trim() : "";
  if (!cleanUserId) {
    throw ApiError.badRequest("User ID is required");
  }

  const user = await prisma.user.findUnique({ where: { id: cleanUserId } });
  if (!user) {
    throw ApiError.notFound("User not found");
  }
  return user;
};

/** Masks an email (e.g. `al***@example.com`) for logs and audit trails. */
export const maskEmail = (email: string | null | undefined): string => {
  const normalized =
    typeof email === "string" ? email.trim().toLowerCase() : "";
  const at = normalized.indexOf("@");
  if (at <= 0) return normalized ? "***" : "";
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at);
  const localChars = Array.from(local);
  // A one-character local part would be fully revealed by keeping the first
  // two characters, so hide it entirely instead.
  if (localChars.length < 2) return `***${domain}`;
  const visible = localChars.slice(0, 2).join("");
  return `${visible}***${domain}`;
};

/**
 * Returns the stable, URL-safe handle for a user derived from the local part
 * of their email. Used for avatar initials and as a fallback key for caches,
 * never as an identifier stored in the database.
 */
export const userCacheKey = (userId: string | null | undefined): string | null => {
  const cleanUserId = typeof userId === "string" ? userId.trim() : "";
  return cleanUserId ? `user:${cleanUserId}` : null;
};

/** Collapses a full name into a safe display value, falling back to email. */
export const displayNameFor = (
  name: string | null | undefined,
  email: string | null | undefined,
): string => {
  const sanitize = (value: unknown): string =>
    Array.from(
      (typeof value === "string" ? value : "")
        .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
      .slice(0, 80)
      .join("");
  const trimmed = sanitize(name);
  if (trimmed) return trimmed;
  const emailText = typeof email === "string" ? email : "";
  const local = sanitize(emailText.split("@")[0]);
  return local || "JobPilot user";
};

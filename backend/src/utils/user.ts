import prisma from "../config/prisma";
import { ApiError } from "./ApiError";

/**
 * Loads the user with the given id or throws when it does not exist.
 * A blank id short-circuits to a 400 before hitting the database.
 */
export const requireUser = async (userId: string) => {
  const cleanUserId = userId?.trim();
  if (!cleanUserId) {
    throw ApiError.badRequest("User ID is required");
  }

  const user = await prisma.user.findUnique({ where: { id: cleanUserId } });
  if (!user) {
    throw ApiError.notFound("User not found");
  }
  return user;
};

/**
 * Returns whether a user exists without loading it, sparing callers the
 * `findUnique` + null-check boilerplate. A blank id is reported as absent.
 */
export const userExists = async (userId: string): Promise<boolean> => {
  const cleanUserId = userId?.trim();
  if (!cleanUserId) return false;

  const user = await prisma.user.findUnique({
    where: { id: cleanUserId },
    select: { id: true },
  });
  return user !== null;
};

/**
 * Looks a user up by email, normalizing case and surrounding whitespace so
 * callers cannot bypass uniqueness checks with capitalization tricks.
 */
export const findUserByEmail = async (email: string) => {
  const normalized = email?.trim().toLowerCase();
  if (!normalized) return null;
  // `email` is unique in the schema, so findUnique is cheaper than findFirst
  // and makes the lookup intent explicit.
  return prisma.user.findUnique({ where: { email: normalized } });
};

/** Masks an email (e.g. `al***@example.com`) for logs and audit trails. */
export const maskEmail = (email: string | null | undefined): string => {
  const normalized = email?.trim().toLowerCase() ?? "";
  const at = normalized.indexOf("@");
  if (at <= 0) return normalized ? "***" : "";
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at);
  const visible = Array.from(local).slice(0, 2).join("");
  return `${visible}***${domain}`;
};

/**
 * Returns the stable, URL-safe handle for a user derived from the local part
 * of their email. Used for avatar initials and as a fallback key for caches,
 * never as an identifier stored in the database.
 */
export const userCacheKey = (userId: string | null | undefined): string | null => {
  const cleanUserId = userId?.trim();
  return cleanUserId ? `user:${cleanUserId}` : null;
};

/** Collapses a full name into a safe display value, falling back to email. */
export const displayNameFor = (name: string | null, email: string): string => {
  const sanitize = (value: string | undefined): string =>
    Array.from((value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim())
      .slice(0, 80)
      .join("");
  const trimmed = sanitize(name ?? undefined);
  if (trimmed) return trimmed;
  const local = sanitize(email.split("@")[0]);
  return local || "JobPilot user";
};

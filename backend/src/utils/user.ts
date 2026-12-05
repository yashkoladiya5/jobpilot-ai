import prisma from "../config/prisma";
import { ApiError } from "./ApiError";

/**
 * Loads the user with the given id or throws when it does not exist.
 * A blank id short-circuits to a 400 before hitting the database.
 */
export const requireUser = async (userId: string) => {
  if (!userId || userId.trim().length === 0) {
    throw ApiError.badRequest("User ID is required");
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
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
  if (!userId || userId.trim().length === 0) return false;

  const user = await prisma.user.findUnique({
    where: { id: userId },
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
  return prisma.user.findFirst({ where: { email: normalized } });
};

/** Collapses a full name into a safe display value, falling back to email. */
export const displayNameFor = (name: string | null, email: string): string => {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  const local = email.split("@")[0]?.trim();
  return local || "JobPilot user";
};

import prisma from "../config/prisma";
import { Prisma, Resume } from "@prisma/client";
import { ApiError } from "./ApiError";

/**
 * Loads a resume owned by the given user, throwing a 404 when it does not exist
 * or belongs to another user. An `include` may be provided to attach related
 * records (e.g. `resumeAnalyses`) to the returned row.
 */
export async function requireOwnedResume(userId: string, resumeId: string): Promise<Resume>;
export async function requireOwnedResume<T extends Prisma.ResumeInclude>(
  userId: string,
  resumeId: string,
  include: T,
): Promise<Prisma.ResumeGetPayload<{ include: T }>>;
export async function requireOwnedResume<T extends Prisma.ResumeInclude>(
  userId: string,
  resumeId: string,
  include?: T,
) {
  const cleanUserId = userId?.trim();
  const cleanResumeId = resumeId?.trim();
  if (!cleanUserId || !cleanResumeId) {
    throw ApiError.badRequest("Resume id and user id are required");
  }
  const resume = await prisma.resume.findFirst({
    where: { id: cleanResumeId, userId: cleanUserId },
    include,
  });
  if (!resume) {
    throw ApiError.notFound("Resume not found");
  }
  return resume;
}
/**
 * Returns whether a resume exists and belongs to the user, sparing callers
 * the findFirst + null-check boilerplate. A blank id is absent.
 */
export async function resumeExistsForUser(userId: string, resumeId: string): Promise<boolean> {
  const cleanUserId = userId?.trim();
  const cleanResumeId = resumeId?.trim();
  if (!cleanUserId || !cleanResumeId) return false;
  const resume = await prisma.resume.findFirst({
    where: { id: cleanResumeId, userId: cleanUserId },
    select: { id: true },
  });
  return resume !== null;
}

/** The user's primary resume, or null when none is marked primary. */
export async function findPrimaryResumeForUser(userId: string): Promise<Resume | null> {
  const cleanUserId = userId?.trim();
  if (!cleanUserId) return null;
  return prisma.resume.findFirst({
    where: { userId: cleanUserId, isPrimary: true },
    orderBy: { createdAt: "desc" },
  });
}

/** Counts the user's uploaded resumes, 0 for blank ids. */
export async function countResumesForUser(userId: string): Promise<number> {
  const cleanUserId = userId?.trim();
  if (!cleanUserId) return 0;
  return prisma.resume.count({ where: { userId: cleanUserId } });
}

/** True when the user already has at least one resume uploaded. */
export async function hasAnyResume(userId: string): Promise<boolean> {
  const cleanUserId = userId?.trim();
  if (!cleanUserId) return false;
  // Distinct from resumeExistsForUser: no specific id is involved, so the
  // probe selects any row owned by the user.
  const resume = await prisma.resume.findFirst({
    where: { userId: cleanUserId },
    select: { id: true },
  });
  return resume !== null;
}

/**
 * Returns the user's most recently uploaded resume, or null when they have
 * none. Used to pre-select a resume for AI analysis without forcing the user
 * to pick one every time.
 */
export async function findLatestResumeForUser(userId: string): Promise<Resume | null> {
  const cleanUserId = userId?.trim();
  if (!cleanUserId) return null;
  return prisma.resume.findFirst({
    where: { userId: cleanUserId },
    orderBy: { createdAt: "desc" },
  });
}

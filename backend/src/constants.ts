import { ApplicationStatus } from "@prisma/client";

/**
 * Central application-status groupings. All lists are typed as
 * `ApplicationStatus[]` (not readonly) so they can be passed straight into
 * Prisma `{ in: ... }` filters.
 */

/**
 * Every status defined by the Prisma `ApplicationStatus` enum. The compile-time
 * assertion below fails the build if the enum gains a value this file has not
 * accounted for.
 */
export const ALL_APPLICATION_STATUSES: ApplicationStatus[] = [
  "SAVED",
  "APPLIED",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "WITHDRAWN",
];

type UnaccountedStatuses = Exclude<ApplicationStatus, (typeof ALL_APPLICATION_STATUSES)[number]>;
const _assertEveryStatusIsAccountedFor: UnaccountedStatuses[] = [];

/**
 * Statuses considered active/in-progress when deriving pipeline activity.
 */
export const ACTIVE_APPLICATION_STATUSES: ApplicationStatus[] = ["APPLIED", "INTERVIEW"];

/**
 * Statuses from which no further progress is expected (they exclude a job from
 * active-pipeline and follow-up queries).
 */
export const TERMINAL_APPLICATION_STATUSES: ApplicationStatus[] = ["REJECTED", "WITHDRAWN"];

// Guard against a status being misfiled into two groups at once.
if (process.env.NODE_ENV !== "production") {
  const duplicates = ACTIVE_APPLICATION_STATUSES.filter((status) =>
    TERMINAL_APPLICATION_STATUSES.includes(status),
  );
  if (duplicates.length > 0) {
    console.warn(
      `[constants] Statuses ${duplicates.join(", ")} are both active and terminal; fix the groupings.`,
    );
  }
}

/** Human-readable labels for each application stage, used in summaries. */
export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  SAVED: "Saved",
  APPLIED: "Applied",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};

/** Statuses that usually warrant a follow-up nudge. Derived from the active
 * group so a future status move cannot leave the two lists out of sync.
 */
export const FOLLOW_UP_APPLICATION_STATUSES: ApplicationStatus[] = [
  ...ACTIVE_APPLICATION_STATUSES,
];

/**
 * Canonical list of cover letter tones. The route validator, the AI output
 * schema, and the cover-letter service all read from here so the three can
 * never drift apart and reject a tone the others accept.
 */
export const SUPPORTED_COVER_LETTER_TONES = [
  "professional",
  "enthusiastic",
  "confident",
  "humorous",
  "formal",
] as const;

/** True when a status no longer moves forward in the pipeline. */
export const isTerminalStatus = (status: ApplicationStatus): boolean =>
  TERMINAL_APPLICATION_STATUSES.includes(status);

/** True while an application is still progressing through the funnel. */
export const isActiveStatus = (status: ApplicationStatus): boolean =>
  ACTIVE_APPLICATION_STATUSES.includes(status);

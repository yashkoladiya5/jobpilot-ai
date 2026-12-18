/**
 * MIME-type → allowed-extension allowlist shared by the upload middleware and
 * the resume file-metadata validator. Keeping one map means the two layers can
 * never disagree about which file formats are accepted.
 */
export const RESUME_MIME_ALLOWLIST = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
] as const;

export type ResumeMimeType = (typeof RESUME_MIME_ALLOWLIST)[number];

export const RESUME_MIME_EXTENSION_MAP: Readonly<
  Record<ResumeMimeType, readonly string[]>
> = {
  "application/pdf": [".pdf"],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "text/plain": [".txt"],
};

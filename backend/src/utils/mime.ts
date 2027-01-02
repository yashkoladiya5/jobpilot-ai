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

/**
 * Extracts the lower-cased extension (including the leading dot) from a file
 * name. Hidden dotfiles such as `.pdf` and names without an extension yield an
 * empty string so they can never match an allowlisted format.
 */
export const resumeExtensionOf = (fileName: string): string => {
  if (typeof fileName !== "string") return "";
  // File names never legitimately contain control bytes; rejecting them
  // avoids logging/extension spoofing tricks such as "resume.pd\nf".
  if (/[\u0000-\u001f\u007f-\u009f]/.test(fileName)) return "";
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) return "";
  return trimmed.slice(lastDot).toLowerCase();
};

/** True when the file name carries any extension in the resume allowlist. */
export const isResumeExtension = (fileName: string): boolean => {
  const extension = resumeExtensionOf(fileName);
  if (!extension) return false;
  return Object.values(RESUME_MIME_EXTENSION_MAP).some((extensions) =>
    extensions.includes(extension)
  );
};

/**
 * Single source of truth for "does this MIME type + filename pair look like an
 * acceptable resume upload?". Shared by multer and the metadata validator so
 * both layers accept and reject exactly the same inputs.
 */
export const isAllowedResumeFile = (mimeType: string, fileName: string): boolean => {
  if (typeof mimeType !== "string") return false;
  const normalizedMime = mimeType.trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(RESUME_MIME_EXTENSION_MAP, normalizedMime)) {
    return false;
  }
  const allowedExtensions =
    RESUME_MIME_EXTENSION_MAP[normalizedMime as ResumeMimeType];
  if (!allowedExtensions) return false;
  const extension = resumeExtensionOf(fileName);
  return extension.length > 0 && allowedExtensions.includes(extension);
};

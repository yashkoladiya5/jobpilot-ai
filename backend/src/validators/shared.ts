/**
 * Validation primitives shared by the Zod schema modules. Keeping the
 * control-character range and the id whitelist in one place means a tightening
 * applies to every endpoint instead of drifting file by file.
 */
export const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
export const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export const hasControlChars = (value: string): boolean => CONTROL_CHARS.test(value);

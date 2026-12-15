import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AuthService } from "../services/auth.service";
import { generateToken, getUserId } from "../middleware/auth";
import { ApiError } from "../utils/ApiError";
import { parsePositiveIntOrThrow } from "../utils/numbers";
import { applyNoStore } from "../utils/cache";

const authService = new AuthService();

const MAX_EMAIL_LENGTH = 254;
const MAX_NAME_LENGTH = 80;

/**
 * Normalizes an email once for every auth flow and rejects non-strings,
 * oversized values, and malformed addresses with the caller's message.
 */
const normalizeEmailInput = (value: unknown, message: string): string => {
  if (typeof value !== "string") {
    throw ApiError.badRequest(message);
  }
  const normalized = value.trim().toLowerCase();
  if (
    normalized.length === 0 ||
    normalized.length > MAX_EMAIL_LENGTH ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)
  ) {
    throw ApiError.badRequest(message);
  }
  return normalized;
};

/** Trims and bounds identifiers so malformed ids never reach the service. */
const requireTrimmedId = (value: unknown, message: string): string => {
  if (typeof value !== "string") {
    throw ApiError.badRequest(message);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 64) {
    throw ApiError.badRequest(message);
  }
  return trimmed;
};

/** Uniform success envelope: 200 for successful operations. */
const ok = (res: Response, message: string, data: unknown): void => {
  applyNoStore(res);
  res.status(200).json({ success: true, message, data });
};

/** Uniform success envelope: 201 for successful operations. */
const created = (res: Response, message: string, data: unknown): void => {
  applyNoStore(res);
  res.status(201).json({ success: true, message, data });
};


/**
 * Handles user registration requests.
 * Expects email, password, and name in the request body.
 */
export const register = asyncHandler(async (req: Request, res: Response) => {
  const { email, password, name } = req.body;

  const normalizedEmail = normalizeEmailInput(email, "A valid email address is required");

  if (typeof password !== "string" || password.length < 6 || password.length > 128) {
    throw ApiError.badRequest("Password must be between 6 and 128 characters long");
  }

  if (typeof name !== "string" || name.trim().length === 0 || name.trim().length > MAX_NAME_LENGTH) {
    throw ApiError.badRequest("Name is required and cannot be empty");
  }

  let user;
  try {
    user = await authService.register(normalizedEmail, password, name.trim());
  } catch (error) {
    // Keep registration from confirming whether an address is already taken.
    if (error instanceof ApiError && /email already in use/i.test(error.message)) {
      throw ApiError.badRequest(
        "Unable to create an account with those details. If you already have an account, please log in."
      );
    }
    throw error;
  }

  const token = generateToken(user.id);
  if (!token) {
    throw ApiError.internal("Failed to issue an authentication token");
  }

  created(res, "User registered successfully. Welcome to JobPilot AI!", { user, token });
});

/**
 * Handles user login requests.
 * Expects email and password in the request body.
 */
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body;

  const normalizedEmail = normalizeEmailInput(
    email,
    "A valid email address is required for login"
  );

  if (typeof password !== "string" || password.length === 0 || password.length > 1024) {
    throw ApiError.badRequest("Password is required for login");
  }

  const user = await authService.login(normalizedEmail, password);
  const token = generateToken(user.id);
  if (!token) {
    throw ApiError.internal("Failed to issue an authentication token");
  }

  ok(res, "Login successful. Welcome back!", { user, token });
});

/**
 * Retrieves the currently authenticated user's profile information.
 */
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const user = await authService.getMe(userId);

  ok(res, "Current user fetched successfully", { user });
});

/**
 * Handles user logout requests.
 * Invalidates the current session token if possible, or lets the client clear it.
 */
export const logout = asyncHandler(async (_req: Request, res: Response) => {
  // Potential server-side logout logic here (e.g. invalidating refresh token or redis session)
  // await authService.logout(userId);

  ok(res, "Logged out successfully. Have a great day!", null);
});

export const deleteAccount = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  await authService.deleteAccount(userId);
  
  ok(res, "Account permanently deleted successfully", null);
});

export const updatePassword = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { oldPassword, newPassword } = req.body;

  if (typeof oldPassword !== "string" || typeof newPassword !== "string") {
    throw ApiError.badRequest("Both old and new passwords are required");
  }

  // The validator already enforces the full policy for this route; this guard
  // keeps direct service callers honest without duplicating complexity rules.
  if (newPassword === oldPassword) {
    throw ApiError.badRequest(
      "New password must be different from the current password"
    );
  }

  await authService.updatePassword(userId, oldPassword, newPassword);

  ok(res, "Password updated successfully", null);
});

export const updateEmail = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { newEmail } = req.body;

  const normalizedEmail =
    typeof newEmail === "string" ? newEmail.trim().toLowerCase() : "";
  // Basic RFC-ish guard for direct callers; the route validator performs the
  // authoritative format check before this handler runs.
  if (
    normalizedEmail.length > 254 ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizedEmail)
  ) {
    throw ApiError.badRequest("A valid new email address is required");
  }

  const user = await authService.updateEmail(userId, normalizedEmail);

  ok(res, "Email address updated successfully", { user });
});

export const updateName = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { newName } = req.body;

  if (typeof newName !== "string") {
    throw ApiError.badRequest("A valid new name is required");
  }
  const trimmedName = newName.trim();
  if (trimmedName.length === 0 || trimmedName.length > MAX_NAME_LENGTH) {
    throw ApiError.badRequest("A valid new name is required");
  }

  const user = await authService.updateName(userId, trimmedName);

  ok(res, "Profile name updated successfully", { user });
});

export const getActiveSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  // Use only the first forwarded hop and bound its length so a spoofed or
  // oversized header cannot poison session metadata.
  const forwarded = req.headers["x-forwarded-for"];
  const firstForwarded = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
    ?.split(",")[0]
    ?.trim()
    .slice(0, 64);
  const clientIp = firstForwarded || req.socket.remoteAddress;

  const sessions = await authService.getActiveSessions(userId, clientIp);

  ok(res, "Active sessions fetched successfully", sessions);
});

export const getLoginHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const history = await authService.getLoginHistory(userId);
  
  ok(res, "Login history fetched successfully", history);
});

export const registerDevice = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { fingerprint, deviceName } = req.body;

  if (typeof fingerprint !== "string" || fingerprint.trim().length === 0 || fingerprint.length > 256) {
    throw ApiError.badRequest("A device fingerprint is required");
  }
  if (deviceName !== undefined && (typeof deviceName !== "string" || deviceName.length > 120)) {
    throw ApiError.badRequest("A valid device name is required");
  }

  const result = await authService.registerDeviceFingerprint(
    userId,
    fingerprint.trim(),
    deviceName?.trim()
  );
  
  ok(res, "Device fingerprint registered successfully", result);
});

export const initiateMfaSetup = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const mfaData = await authService.initiateMfaSetup(userId);
  
  ok(res, "MFA setup initiated successfully", mfaData);
});

export const verifyMfaSetup = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { code } = req.body;

  if (!code || typeof code !== "string") {
    throw ApiError.badRequest("A verification code is required");
  }

  const mfaData = await authService.verifyMfaSetup(userId, code);
  
  ok(res, "MFA setup verified successfully", mfaData);
});

export const generateBackupCodes = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const backupData = await authService.generateBackupCodes(userId);
  
  ok(res, "Backup codes generated successfully", backupData);
});

export const initiatePasswordlessLogin = asyncHandler(async (req: Request, res: Response) => {
  const { email } = req.body;

  const normalizedEmail = normalizeEmailInput(email, "A valid email address is required");

  const result = await authService.initiatePasswordlessLogin(normalizedEmail);

  ok(res, "Passwordless login initiated", result);
});

export const initiateSmsTwoFactor = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { phoneNumber } = req.body;

  if (typeof phoneNumber !== "string") {
    throw ApiError.badRequest("Phone number is required.");
  }
  const trimmedPhone = phoneNumber.trim();
  if (trimmedPhone.length < 10 || trimmedPhone.length > 20) {
    throw ApiError.badRequest("Phone number is required.");
  }

  const smsData = await authService.initiateSmsTwoFactor(userId, trimmedPhone);

  ok(res, "SMS 2FA initiated successfully", smsData);
});

export const getLoginStreak = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const streakData = await authService.getLoginStreak(userId);
  
  ok(res, "Login streak fetched successfully", streakData);
});

export const revokeSession = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const sessionId = requireTrimmedId(req.params.sessionId, "Session ID is required");

  const result = await authService.revokeSession(userId, sessionId);

  ok(res, "Session revoked successfully", result);
});

export const exportUserData = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const exportedData = await authService.exportUserData(userId);
  
  ok(res, "User data exported successfully", exportedData);
});

export const getUserSecurityScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const scoreData = await authService.getUserSecurityScore(userId);
  
  ok(res, "User security score calculated successfully", scoreData);
});

export const trustDevice = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { deviceId, deviceName } = req.body;

  if (!deviceId || typeof deviceId !== "string") {
    throw ApiError.badRequest("A deviceId is required to trust a device");
  }

  const result = await authService.trustDevice(userId, deviceId, deviceName);
  
  ok(res, "Device trusted successfully", result);
});

export const getProfileCompleteness = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const scoreData = await authService.getProfileCompleteness(userId);
  
  ok(res, "Profile completeness calculated successfully", scoreData);
});

export const verifyEmailDomain = asyncHandler(async (req: Request, res: Response) => {
  const { email } = req.body;

  const normalizedEmail = normalizeEmailInput(
    email,
    "A valid email string is required"
  );

  const result = await authService.verifyEmailDomain(normalizedEmail);

  ok(res, result.message, result);
});

export const toggleTwoFactorAuth = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { enable } = req.body;

  if (typeof enable !== "boolean") {
    throw ApiError.badRequest("A boolean 'enable' value is required");
  }

  const result = await authService.toggleTwoFactorAuth(userId, enable);

  ok(res, result.message, result);
});

export const verifySessionHealth = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const healthData = await authService.verifySessionHealth(userId);
  
  ok(res, "Session health verified successfully", healthData);
});

export const revokeOtherSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { currentSessionId } = req.body;
  
  const sessionId = requireTrimmedId(
    currentSessionId,
    "Current session ID is required"
  );

  const result = await authService.revokeOtherSessions(userId, sessionId);
  
  ok(res, "Other sessions revoked successfully", result);
});

export const terminateIdleSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { idleThresholdMinutes } = req.body;

  if (idleThresholdMinutes !== undefined &&
      (typeof idleThresholdMinutes !== "number" || !Number.isFinite(idleThresholdMinutes) || idleThresholdMinutes <= 0)) {
    throw ApiError.badRequest("idleThresholdMinutes must be a positive number");
  }
  const safeThreshold =
    idleThresholdMinutes === undefined
      ? undefined
      : Math.min(Math.floor(idleThresholdMinutes), 525600);

  const result = await authService.terminateIdleSessions(userId, safeThreshold);
  
  ok(res, "Idle sessions terminated successfully", result);
});

export const revokeAllSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await authService.revokeAllSessions(userId);
  
  ok(res, "All sessions revoked successfully", result);
});

export const getAccountSecurityAudit = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const auditData = await authService.getAccountSecurityAudit(userId);
  
  ok(res, "Security audit completed successfully", auditData);
});

export const getEmailAliases = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getEmailAliases(userId);
  ok(res, "Email aliases fetched successfully", result);
});

export const addEmailAlias = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { aliasEmail } = req.body;

  const normalizedAlias = normalizeEmailInput(
    aliasEmail,
    "A valid alias email address is required"
  );

  const result = await authService.addEmailAlias(userId, normalizedAlias);
  created(res, "Email alias added successfully", result);
});

export const removeEmailAlias = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { aliasEmail } = req.body;

  const normalizedAlias = normalizeEmailInput(
    aliasEmail,
    "An alias email address is required"
  );

  const result = await authService.removeEmailAlias(userId, normalizedAlias);
  ok(res, "Email alias removed successfully", result);
});

export const getTrustedDevices = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getTrustedDevices(userId);
  ok(res, "Trusted devices fetched successfully", result);
});

export const getSessionMapCoordinates = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getSessionMapCoordinates(userId);
  ok(res, "Session map coordinates fetched successfully", result);
});

export const registerDeviceLocation = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { deviceId, locationData } = req.body;

  const cleanDeviceId = requireTrimmedId(
    deviceId,
    "Device ID and valid locationData (lat, lng, name) are required"
  );
  const lat = locationData?.lat;
  const lng = locationData?.lng;
  const name = locationData?.name;

  if (
    typeof lat !== "number" ||
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    typeof lng !== "number" ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180 ||
    typeof name !== "string" ||
    name.trim().length === 0 ||
    name.length > 120
  ) {
    throw ApiError.badRequest("Device ID and valid locationData (lat, lng, name) are required");
  }

  const result = await authService.registerDeviceLocation(userId, cleanDeviceId, {
    lat,
    lng,
    name: name.trim(),
  });
  ok(res, "Device location registered successfully", result);
});

export const renameTrustedDevice = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const deviceId = requireTrimmedId(req.params.deviceId, "A deviceId is required");
  const { newName } = req.body;

  if (typeof newName !== "string") {
    throw ApiError.badRequest("A valid new name is required");
  }
  const trimmedName = newName.trim();
  if (trimmedName.length === 0 || trimmedName.length > MAX_NAME_LENGTH) {
    throw ApiError.badRequest("A valid new name is required");
  }

  const result = await authService.renameTrustedDevice(userId, deviceId, trimmedName);
  ok(res, result.message, result);
});

export const requirePasswordReset = asyncHandler(async (req: Request, res: Response) => {
  const adminId = getUserId(req); // Assuming caller is admin
  const targetUserId = requireTrimmedId(
    req.params.targetUserId,
    "A targetUserId path parameter is required"
  );
  const { reason } = req.body;

  const result = await authService.requirePasswordReset(adminId, targetUserId, reason);
  ok(res, result.message, result);
});

export const requireTwoFactorSetup = asyncHandler(async (req: Request, res: Response) => {
  const adminId = getUserId(req);
  const targetUserId = requireTrimmedId(
    req.params.targetUserId,
    "A targetUserId path parameter is required"
  );
  const { reason } = req.body;

  const result = await authService.requireTwoFactorSetup(adminId, targetUserId, reason);
  ok(res, result.message, result);
});

export const checkPasswordStrength = asyncHandler(async (req: Request, res: Response) => {
  const { password } = req.body;

  if (typeof password !== "string" || password.length === 0 || password.length > 1024) {
    throw ApiError.badRequest("Password is required");
  }

  const result = await authService.checkPasswordStrength(password);
  ok(res, "Password strength evaluated", result);
});

export const checkPasswordBreach = asyncHandler(async (req: Request, res: Response) => {
  const { password } = req.body;

  if (typeof password !== "string" || password.length === 0 || password.length > 1024) {
    throw ApiError.badRequest("Password is required");
  }

  const result = await authService.checkPasswordBreach(password);
  ok(res, "Password breach check completed", result);
});

export const analyzeAuthenticationPatterns = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await authService.analyzeAuthenticationPatterns(userId);
  ok(res, "Authentication patterns analyzed", result);
});

export const analyzePasswordAge = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await authService.analyzePasswordAge(userId);
  ok(res, "Password age analyzed", result);
});

export const checkPasswordResetFlag = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await authService.checkPasswordResetFlag(userId);
  ok(res, "Password reset flag checked", result);
});

export const triggerPasswordReset = asyncHandler(async (req: Request, res: Response) => {
  const adminId = getUserId(req); // assuming caller is an admin
  const targetUserId = requireTrimmedId(
    req.body?.targetUserId,
    "Target user ID is required"
  );

  const result = await authService.triggerPasswordReset(adminId, targetUserId);
  ok(res, "Password reset triggered", result);
});

export const enforceSessionTimeout = asyncHandler(async (req: Request, res: Response) => {
  const adminId = getUserId(req); // assuming caller is an admin
  const targetUserId = requireTrimmedId(
    req.body?.targetUserId,
    "Target user ID is required"
  );

  const result = await authService.enforceSessionTimeout(adminId, targetUserId);
  ok(res, "Session timeout enforced", result);
});

export const getDeviceUsageReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await authService.getDeviceUsageReport(userId);
  ok(res, "Device usage report generated", result);
});

export const getAccountActivityDigest = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await authService.getAccountActivityDigest(userId);
  ok(res, "Account activity digest generated", result);
});

export const getPasswordExpiryReminder = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  // Bound the reminder window to one year; larger values add no value and
  // would scan an unnecessarily long history.
  const rotationDays = Math.min(
    parsePositiveIntOrThrow(req.query.rotationDays, 90, "rotationDays must be a positive integer"),
    365
  );

  const result = await authService.getPasswordExpiryReminder(userId, rotationDays);
  ok(res, "Password expiry reminder generated", result);
});

export const auditSessionGeoAnomalies = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await authService.auditSessionGeoAnomalies(userId);
  ok(res, "Session geo audit complete", result);
});

export const getBackupCodeUsageReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getBackupCodeUsageReport(userId);
  ok(res, "Backup code usage report generated successfully", result);
});

export const getSignInPatternReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getSignInPatternReport(userId);
  ok(res, "Sign-in pattern report generated successfully", result);
});

export const getAccountSecurityChecklist = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getAccountSecurityChecklist(userId);
  ok(res, "Account security checklist evaluated successfully", result);
});

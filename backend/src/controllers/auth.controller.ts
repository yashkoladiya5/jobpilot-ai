import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { AuthService } from "../services/auth.service";
import { generateToken, getUserId } from "../middleware/auth";
import { ApiError } from "../utils/ApiError";
import { parsePositiveIntOrThrow } from "../utils/numbers";

const authService = new AuthService();

/**
 * Handles user registration requests.
 * Expects email, password, and name in the request body.
 */
export const register = asyncHandler(async (req: Request, res: Response) => {
  const { email, password, name } = req.body;

  if (!email || !email.includes('@')) {
    throw ApiError.badRequest("A valid email address is required");
  }

  if (!password || password.length < 6) {
    throw ApiError.badRequest("Password must be at least 6 characters long");
  }

  if (!name || name.trim().length === 0) {
    throw ApiError.badRequest("Name is required and cannot be empty");
  }

  const user = await authService.register(email, password, name);
  const token = generateToken(user.id);

  res.status(201).json({
    success: true,
    message: "User registered successfully. Welcome to JobPilot AI!",
    data: { user, token },
  });
});

/**
 * Handles user login requests.
 * Expects email and password in the request body.
 */
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    throw ApiError.badRequest("A valid email address is required for login");
  }

  if (!password || typeof password !== 'string') {
    throw ApiError.badRequest("Password is required for login");
  }

  const user = await authService.login(email.toLowerCase().trim(), password);
  const token = generateToken(user.id);

  res.status(200).json({
    success: true,
    message: "Login successful. Welcome back!",
    data: { user, token },
  });
});

/**
 * Retrieves the currently authenticated user's profile information.
 */
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const user = await authService.getMe(userId);

  res.status(200).json({
    success: true,
    message: "Current user fetched successfully",
    data: { user },
  });
});

/**
 * Handles user logout requests.
 * Invalidates the current session token if possible, or lets the client clear it.
 */
export const logout = asyncHandler(async (_req: Request, res: Response) => {
  // Potential server-side logout logic here (e.g. invalidating refresh token or redis session)
  // await authService.logout(userId);

  res.status(200).json({
    success: true,
    message: "Logged out successfully. Have a great day!",
    data: null,
  });
});

export const deleteAccount = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  await authService.deleteAccount(userId);
  
  res.status(200).json({
    success: true,
    message: "Account permanently deleted successfully",
    data: null,
  });
});

export const updatePassword = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { oldPassword, newPassword } = req.body;
  
  if (!oldPassword || !newPassword) {
    throw ApiError.badRequest("Both old and new passwords are required");
  }

  if (newPassword.length < 6) {
    throw ApiError.badRequest("New password must be at least 6 characters long");
  }

  await authService.updatePassword(userId, oldPassword, newPassword);
  
  res.status(200).json({
    success: true,
    message: "Password updated successfully",
    data: null,
  });
});

export const updateEmail = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { newEmail } = req.body;
  
  if (!newEmail || typeof newEmail !== 'string' || !newEmail.includes('@')) {
    throw ApiError.badRequest("A valid new email address is required");
  }

  const user = await authService.updateEmail(userId, newEmail.toLowerCase().trim());
  
  res.status(200).json({
    success: true,
    message: "Email address updated successfully",
    data: { user },
  });
});

export const updateName = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { newName } = req.body;
  
  if (!newName || typeof newName !== 'string' || newName.trim().length === 0) {
    throw ApiError.badRequest("A valid new name is required");
  }

  const user = await authService.updateName(userId, newName.trim());
  
  res.status(200).json({
    success: true,
    message: "Profile name updated successfully",
    data: { user },
  });
});

export const getActiveSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  // Extract client IP (e.g. from x-forwarded-for or connection)
  const clientIp = req.headers['x-forwarded-for']?.toString() || req.socket.remoteAddress;
  
  const sessions = await authService.getActiveSessions(userId, clientIp);
  
  res.status(200).json({
    success: true,
    message: "Active sessions fetched successfully",
    data: sessions,
  });
});

export const getLoginHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const history = await authService.getLoginHistory(userId);
  
  res.status(200).json({
    success: true,
    message: "Login history fetched successfully",
    data: history,
  });
});

export const registerDevice = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { fingerprint, deviceName } = req.body;

  if (!fingerprint || typeof fingerprint !== "string") {
    throw ApiError.badRequest("A device fingerprint is required");
  }

  const result = await authService.registerDeviceFingerprint(userId, fingerprint, deviceName);
  
  res.status(200).json({
    success: true,
    message: "Device fingerprint registered successfully",
    data: result,
  });
});

export const initiateMfaSetup = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const mfaData = await authService.initiateMfaSetup(userId);
  
  res.status(200).json({
    success: true,
    message: "MFA setup initiated successfully",
    data: mfaData,
  });
});

export const verifyMfaSetup = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { code } = req.body;

  if (!code || typeof code !== "string") {
    throw ApiError.badRequest("A verification code is required");
  }

  const mfaData = await authService.verifyMfaSetup(userId, code);
  
  res.status(200).json({
    success: true,
    message: "MFA setup verified successfully",
    data: mfaData,
  });
});

export const generateBackupCodes = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const backupData = await authService.generateBackupCodes(userId);
  
  res.status(200).json({
    success: true,
    message: "Backup codes generated successfully",
    data: backupData,
  });
});

export const initiatePasswordlessLogin = asyncHandler(async (req: Request, res: Response) => {
  const { email } = req.body;
  
  if (!email || typeof email !== 'string' || !email.includes('@')) {
    throw ApiError.badRequest("A valid email address is required");
  }

  const result = await authService.initiatePasswordlessLogin(email);
  
  res.status(200).json({
    success: true,
    message: "Passwordless login initiated",
    data: result,
  });
});

export const initiateSmsTwoFactor = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { phoneNumber } = req.body;
  
  if (!phoneNumber) {
    throw ApiError.badRequest("Phone number is required.");
  }
  
  const smsData = await authService.initiateSmsTwoFactor(userId, phoneNumber);
  
  res.status(200).json({
    success: true,
    message: "SMS 2FA initiated successfully",
    data: smsData,
  });
});

export const getLoginStreak = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const streakData = await authService.getLoginStreak(userId);
  
  res.status(200).json({
    success: true,
    message: "Login streak fetched successfully",
    data: streakData,
  });
});

export const revokeSession = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { sessionId } = req.params;
  
  if (!sessionId) {
    throw ApiError.badRequest("Session ID is required");
  }
  
  const result = await authService.revokeSession(userId, sessionId);
  
  res.status(200).json({
    success: true,
    message: "Session revoked successfully",
    data: result,
  });
});

export const exportUserData = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const exportedData = await authService.exportUserData(userId);
  
  res.status(200).json({
    success: true,
    message: "User data exported successfully",
    data: exportedData,
  });
});

export const getUserSecurityScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const scoreData = await authService.getUserSecurityScore(userId);
  
  res.status(200).json({
    success: true,
    message: "User security score calculated successfully",
    data: scoreData,
  });
});

export const trustDevice = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { deviceId, deviceName } = req.body;

  if (!deviceId || typeof deviceId !== "string") {
    throw ApiError.badRequest("A deviceId is required to trust a device");
  }

  const result = await authService.trustDevice(userId, deviceId, deviceName);
  
  res.status(200).json({
    success: true,
    message: "Device trusted successfully",
    data: result,
  });
});

export const getProfileCompleteness = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const scoreData = await authService.getProfileCompleteness(userId);
  
  res.status(200).json({
    success: true,
    message: "Profile completeness calculated successfully",
    data: scoreData,
  });
});

export const verifyEmailDomain = asyncHandler(async (req: Request, res: Response) => {
  const { email } = req.body;
  
  if (!email || typeof email !== 'string') {
    throw ApiError.badRequest("A valid email string is required");
  }
  
  const result = await authService.verifyEmailDomain(email);
  
  res.status(200).json({
    success: true,
    message: result.message,
    data: result,
  });
});

export const toggleTwoFactorAuth = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { enable } = req.body;
  
  if (typeof enable !== 'boolean') {
    throw ApiError.badRequest("A boolean 'enable' value is required");
  }
  
  const result = await authService.toggleTwoFactorAuth(userId, enable);
  
  res.status(200).json({
    success: true,
    message: result.message,
    data: result,
  });
});

export const verifySessionHealth = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const healthData = await authService.verifySessionHealth(userId);
  
  res.status(200).json({
    success: true,
    message: "Session health verified successfully",
    data: healthData,
  });
});

export const revokeOtherSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { currentSessionId } = req.body;
  
  if (!currentSessionId) {
    throw ApiError.badRequest("Current session ID is required");
  }
  
  const result = await authService.revokeOtherSessions(userId, currentSessionId);
  
  res.status(200).json({
    success: true,
    message: "Other sessions revoked successfully",
    data: result,
  });
});

export const terminateIdleSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { idleThresholdMinutes } = req.body;

  if (idleThresholdMinutes !== undefined &&
      (typeof idleThresholdMinutes !== "number" || !Number.isFinite(idleThresholdMinutes) || idleThresholdMinutes <= 0)) {
    throw ApiError.badRequest("idleThresholdMinutes must be a positive number");
  }

  const result = await authService.terminateIdleSessions(userId, idleThresholdMinutes);
  
  res.status(200).json({
    success: true,
    message: "Idle sessions terminated successfully",
    data: result,
  });
});

export const revokeAllSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await authService.revokeAllSessions(userId);
  
  res.status(200).json({
    success: true,
    message: "All sessions revoked successfully",
    data: result,
  });
});

export const getAccountSecurityAudit = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const auditData = await authService.getAccountSecurityAudit(userId);
  
  res.status(200).json({
    success: true,
    message: "Security audit completed successfully",
    data: auditData,
  });
});

export const getEmailAliases = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getEmailAliases(userId);
  res.status(200).json({ success: true, message: "Email aliases fetched successfully", data: result });
});

export const addEmailAlias = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { aliasEmail } = req.body;

  if (!aliasEmail || typeof aliasEmail !== "string" || !aliasEmail.includes("@")) {
    throw ApiError.badRequest("A valid alias email address is required");
  }

  const result = await authService.addEmailAlias(userId, aliasEmail);
  res.status(201).json({ success: true, message: "Email alias added successfully", data: result });
});

export const removeEmailAlias = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { aliasEmail } = req.body;

  if (!aliasEmail || typeof aliasEmail !== "string") {
    throw ApiError.badRequest("An alias email address is required");
  }

  const result = await authService.removeEmailAlias(userId, aliasEmail);
  res.status(200).json({ success: true, message: "Email alias removed successfully", data: result });
});

export const getTrustedDevices = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getTrustedDevices(userId);
  res.status(200).json({ success: true, message: "Trusted devices fetched successfully", data: result });
});

export const getSessionMapCoordinates = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getSessionMapCoordinates(userId);
  res.status(200).json({ success: true, message: "Session map coordinates fetched successfully", data: result });
});

export const registerDeviceLocation = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { deviceId, locationData } = req.body;
  
  if (!deviceId || !locationData || !locationData.lat || !locationData.lng || !locationData.name) {
    throw ApiError.badRequest("Device ID and valid locationData (lat, lng, name) are required");
  }
  
  const result = await authService.registerDeviceLocation(userId, deviceId, locationData);
  res.status(200).json({ success: true, message: "Device location registered successfully", data: result });
});

export const renameTrustedDevice = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { deviceId } = req.params;
  const { newName } = req.body;

  if (!deviceId) {
    throw ApiError.badRequest("A deviceId is required");
  }

  if (!newName || typeof newName !== "string" || newName.trim().length === 0) {
    throw ApiError.badRequest("A valid new name is required");
  }

  const result = await authService.renameTrustedDevice(userId, deviceId, newName);
  res.status(200).json({ success: true, message: result.message, data: result });
});

export const requirePasswordReset = asyncHandler(async (req: Request, res: Response) => {
  const adminId = getUserId(req); // Assuming caller is admin
  const { targetUserId } = req.params;
  const { reason } = req.body;

  if (!targetUserId) {
    throw ApiError.badRequest("A targetUserId path parameter is required");
  }

  const result = await authService.requirePasswordReset(adminId, targetUserId, reason);
  res.status(200).json({ success: true, message: result.message, data: result });
});

export const requireTwoFactorSetup = asyncHandler(async (req: Request, res: Response) => {
  const adminId = getUserId(req);
  const { targetUserId } = req.params;
  const { reason } = req.body;

  if (!targetUserId) {
    throw ApiError.badRequest("A targetUserId path parameter is required");
  }

  const result = await authService.requireTwoFactorSetup(adminId, targetUserId, reason);
  res.status(200).json({ success: true, message: result.message, data: result });
});

export const checkPasswordStrength = asyncHandler(async (req: Request, res: Response) => {
  const { password } = req.body;
  
  const result = await authService.checkPasswordStrength(password);
  res.status(200).json({ success: true, message: "Password strength evaluated", data: result });
});

export const checkPasswordBreach = asyncHandler(async (req: Request, res: Response) => {
  const { password } = req.body;
  
  const result = await authService.checkPasswordBreach(password);
  res.status(200).json({ success: true, message: "Password breach check completed", data: result });
});

export const analyzeAuthenticationPatterns = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await authService.analyzeAuthenticationPatterns(userId);
  res.status(200).json({ success: true, message: "Authentication patterns analyzed", data: result });
});

export const analyzePasswordAge = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await authService.analyzePasswordAge(userId);
  res.status(200).json({ success: true, message: "Password age analyzed", data: result });
});

export const checkPasswordResetFlag = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await authService.checkPasswordResetFlag(userId);
  res.status(200).json({ success: true, message: "Password reset flag checked", data: result });
});

export const triggerPasswordReset = asyncHandler(async (req: Request, res: Response) => {
  const adminId = getUserId(req); // assuming caller is an admin
  const { targetUserId } = req.body;

  if (!targetUserId) {
    throw ApiError.badRequest("Target user ID is required");
  }

  const result = await authService.triggerPasswordReset(adminId, targetUserId);
  res.status(200).json({ success: true, message: "Password reset triggered", data: result });
});

export const enforceSessionTimeout = asyncHandler(async (req: Request, res: Response) => {
  const adminId = getUserId(req); // assuming caller is an admin
  const { targetUserId } = req.body;

  if (!targetUserId) {
    throw ApiError.badRequest("Target user ID is required");
  }

  const result = await authService.enforceSessionTimeout(adminId, targetUserId);
  res.status(200).json({ success: true, message: "Session timeout enforced", data: result });
});

export const getDeviceUsageReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await authService.getDeviceUsageReport(userId);
  res.status(200).json({ success: true, message: "Device usage report generated", data: result });
});

export const getAccountActivityDigest = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await authService.getAccountActivityDigest(userId);
  res.status(200).json({ success: true, message: "Account activity digest generated", data: result });
});

export const getPasswordExpiryReminder = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const rotationDays = parsePositiveIntOrThrow(req.query.rotationDays, 90, "rotationDays must be a positive integer");

  const result = await authService.getPasswordExpiryReminder(userId, rotationDays);
  res.status(200).json({ success: true, message: "Password expiry reminder generated", data: result });
});

export const auditSessionGeoAnomalies = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await authService.auditSessionGeoAnomalies(userId);
  res.status(200).json({ success: true, message: "Session geo audit complete", data: result });
});

export const getBackupCodeUsageReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getBackupCodeUsageReport(userId);
  res.status(200).json({
    success: true,
    message: "Backup code usage report generated successfully",
    data: result
  });
});

export const getSignInPatternReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getSignInPatternReport(userId);
  res.status(200).json({
    success: true,
    message: "Sign-in pattern report generated successfully",
    data: result
  });
});

export const getAccountSecurityChecklist = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await authService.getAccountSecurityChecklist(userId);
  res.status(200).json({
    success: true,
    message: "Account security checklist evaluated successfully",
    data: result
  });
});

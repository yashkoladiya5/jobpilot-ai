import { Router } from "express";
import {
  register,
  login,
  getMe,
  deleteAccount,
  updatePassword,
  updateEmail,
  updateName,
  getActiveSessions,
  getLoginHistory,
  registerDevice,
  initiateMfaSetup,
  verifyMfaSetup,
  generateBackupCodes,
  initiatePasswordlessLogin,
  initiateSmsTwoFactor,
  getLoginStreak,
  revokeSession,
  exportUserData,
  getUserSecurityScore,
  trustDevice,
  getProfileCompleteness,
  verifyEmailDomain,
  toggleTwoFactorAuth,
  verifySessionHealth,
  revokeOtherSessions,
  terminateIdleSessions,
  revokeAllSessions,
  getAccountSecurityAudit,
  getEmailAliases,
  addEmailAlias,
  removeEmailAlias,
  getTrustedDevices,
  getSessionMapCoordinates,
  registerDeviceLocation,
  renameTrustedDevice,
  requirePasswordReset,
  requireTwoFactorSetup,
  checkPasswordStrength,
  checkPasswordBreach,
  analyzeAuthenticationPatterns,
  analyzePasswordAge,
  checkPasswordResetFlag,
  triggerPasswordReset,
  enforceSessionTimeout,
  getDeviceUsageReport,
  getAccountActivityDigest,
  getPasswordExpiryReminder,
  auditSessionGeoAnomalies,
  getBackupCodeUsageReport,
  getSignInPatternReport,
  getAccountSecurityChecklist,
} from "../controllers/auth.controller";
import { authenticate, requireAdmin } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  registerSchema,
  loginSchema,
  adminReasonSchema,
  adminTargetUserSchema,
  emailAliasSchema,
  changePasswordSchema,
  deviceIdParamSchema,
  passwordCheckSchema,
  sessionIdParamSchema,
  targetUserIdParamSchema,
  updateEmailSchema,
  updateNameSchema,
  deviceLocationSchema,
  idleSessionsSchema,
  passwordlessInitiateSchema,
  registerDeviceSchema,
  renameDeviceSchema,
  smsTwoFactorSchema,
  toggleTwoFactorSchema,
  trustDeviceSchema,
  verifyMfaSchema,
} from "../validators/auth.validator";
import { authLimiter } from "../middleware/rateLimiter";

// Router instance specifically for authentication endpoints
const router = Router();

// Dynamic auth routes share a small set of parameter names. Validate each
// once here so blank or oversized ids never reach the database.
router.param("sessionId", validate(sessionIdParamSchema));
router.param("deviceId", validate(deviceIdParamSchema));
router.param("targetUserId", validate(targetUserIdParamSchema));

// -----------------------------------------------------------------------
// Public endpoints (no authentication)
// -----------------------------------------------------------------------
// verify-domain is intentionally unauthenticated: it is used pre-signup to
// check whether an email's domain is disposable/blocked.
router.post(
  "/verify-domain",
  authLimiter,
  validate(passwordlessInitiateSchema),
  verifyEmailDomain
);
// register/login are rate-limited (authLimiter) and schema-validated.
router.post("/register", authLimiter, validate(registerSchema), register);
router.post("/login", authLimiter, validate(loginSchema), login);
// passwordless initiation is unauthenticated by design: it only sends a
// magic link to the given address and never reveals account existence.
router.post(
  "/passwordless/initiate",
  authLimiter,
  validate(passwordlessInitiateSchema),
  initiatePasswordlessLogin
);

// -----------------------------------------------------------------------
// Account profile & credentials
// -----------------------------------------------------------------------
router.get("/me", authenticate, getMe);
router.delete("/me", authenticate, deleteAccount);
// Password changes are rate-limited too: an attacker with a stolen token must
// not be able to brute-force the current password.
router.patch(
  "/password",
  authenticate,
  authLimiter,
  validate(changePasswordSchema),
  updatePassword
);
router.patch("/email", authenticate, validate(updateEmailSchema), updateEmail);
router.patch("/name", authenticate, validate(updateNameSchema), updateName);
router.get("/profile-completeness", authenticate, getProfileCompleteness);
router.get("/export", authenticate, exportUserData);

// -----------------------------------------------------------------------
// Devices & sessions
// -----------------------------------------------------------------------
router.get("/sessions", authenticate, getActiveSessions);
router.delete("/sessions/other", authenticate, revokeOtherSessions);
router.delete(
  "/sessions/idle",
  authenticate,
  validate(idleSessionsSchema),
  terminateIdleSessions
);
router.delete("/sessions", authenticate, revokeAllSessions);
router.delete("/sessions/:sessionId", authenticate, revokeSession);
router.get("/sessions/map", authenticate, getSessionMapCoordinates);
router.get("/session/health", authenticate, verifySessionHealth);
router.get("/login-history", authenticate, getLoginHistory);
router.post("/device", authenticate, validate(registerDeviceSchema), registerDevice);
router.get("/device/trust", authenticate, getTrustedDevices);
router.post(
  "/device/trust",
  authenticate,
  validate(trustDeviceSchema),
  trustDevice
);
router.patch(
  "/device/:deviceId/rename",
  authenticate,
  validate(renameDeviceSchema),
  renameTrustedDevice
);
router.post(
  "/device/location",
  authenticate,
  validate(deviceLocationSchema),
  registerDeviceLocation
);
router.get("/trusted-devices", authenticate, getTrustedDevices);
router.get("/device-usage-report", authenticate, getDeviceUsageReport);

// -----------------------------------------------------------------------
// MFA (multi-factor authentication)
// -----------------------------------------------------------------------
router.post("/mfa/initiate", authenticate, initiateMfaSetup);
router.post(
  "/mfa/sms/initiate",
  authenticate,
  authLimiter,
  validate(smsTwoFactorSchema),
  initiateSmsTwoFactor
);
router.post(
  "/mfa/verify",
  authenticate,
  authLimiter,
  validate(verifyMfaSchema),
  verifyMfaSetup
);
router.patch(
  "/mfa/toggle",
  authenticate,
  validate(toggleTwoFactorSchema),
  toggleTwoFactorAuth
);
router.post("/mfa/backup-codes", authenticate, generateBackupCodes);
router.post("/2fa/backup-codes", authenticate, generateBackupCodes);
router.get("/backup-codes/usage", authenticate, getBackupCodeUsageReport);

// -----------------------------------------------------------------------
// Email aliases
// -----------------------------------------------------------------------
router.get("/email-aliases", authenticate, getEmailAliases);
router.post(
  "/email-aliases",
  authenticate,
  validate(emailAliasSchema),
  addEmailAlias
);
router.delete(
  "/email-aliases",
  authenticate,
  validate(emailAliasSchema),
  removeEmailAlias
);

// -----------------------------------------------------------------------
// Password hygiene & security analytics
// -----------------------------------------------------------------------
router.post(
  "/password-strength",
  authenticate,
  validate(passwordCheckSchema),
  checkPasswordStrength
);
router.post(
  "/password-breach-check",
  authenticate,
  validate(passwordCheckSchema),
  checkPasswordBreach
);
router.get("/password-age", authenticate, analyzePasswordAge);
router.get("/password-reset-flag", authenticate, checkPasswordResetFlag);
router.get("/password-expiry", authenticate, getPasswordExpiryReminder);
router.get("/auth-patterns", authenticate, analyzeAuthenticationPatterns);
router.get("/security-score", authenticate, getUserSecurityScore);
router.get("/security-audit", authenticate, getAccountSecurityAudit);
router.get("/security-checklist", authenticate, getAccountSecurityChecklist);
router.get("/geo-anomalies", authenticate, auditSessionGeoAnomalies);
router.get("/sign-in-patterns", authenticate, getSignInPatternReport);
router.get("/activity-digest", authenticate, getAccountActivityDigest);
router.get("/streak", authenticate, getLoginStreak);

// -----------------------------------------------------------------------
// Administrative actions: authenticated AND allowlisted via ADMIN_USER_IDS.
// -----------------------------------------------------------------------
router.post(
  "/admin/require-password-reset/:targetUserId",
  authenticate,
  requireAdmin,
  validate(adminReasonSchema),
  requirePasswordReset
);
router.post(
  "/admin/require-2fa-setup/:targetUserId",
  authenticate,
  requireAdmin,
  validate(adminReasonSchema),
  requireTwoFactorSetup
);
router.post(
  "/admin/enforce-session-timeout",
  authenticate,
  requireAdmin,
  validate(adminTargetUserSchema),
  enforceSessionTimeout
);
router.post(
  "/trigger-password-reset",
  authenticate,
  requireAdmin,
  validate(adminTargetUserSchema),
  triggerPasswordReset
);

export default router;

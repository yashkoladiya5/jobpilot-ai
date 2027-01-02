import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../config/prisma";
import { ApiError } from "../utils/ApiError";
import { clampNumber, randInt } from "../utils/math";
import { MS_PER_DAY, MS_PER_MINUTE, daysAgo, elapsedDays } from "../utils/dates";

const userSelect = {
  id: true,
  email: true,
  name: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Handles business logic for user authentication, registration, and profile retrieval.
 */
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const normalizeEmail = (email: string): string =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

const assertValidEmail = (email: string, message: string): string => {
  const normalized = normalizeEmail(email);
  if (
    !normalized ||
    normalized.length > 254 ||
    /[\u0000-\u001f\u007f]/.test(normalized) ||
    !EMAIL_PATTERN.test(normalized)
  ) {
    throw ApiError.badRequest(message);
  }
  return normalized;
};

/**
 * bcrypt cost factor. 12 keeps hashing strong on modern hardware; existing
 * hashes stay verifiable because bcrypt reads the cost from the hash itself.
 */
const BCRYPT_ROUNDS = 12;

/** Mirrors the registration password policy for registration and password-change flows. */
const assertStrongPassword = (password: string, subject = "New password"): void => {
  if (typeof password !== "string" || password.length < 8) {
    throw ApiError.badRequest(`${subject} must be at least 8 characters`);
  }
  if (password.length > 128) {
    throw ApiError.badRequest(`${subject} must not exceed 128 characters`);
  }
  if (/[\u0000-\u001f\u007f]/.test(password)) {
    throw ApiError.badRequest(`${subject} contains invalid characters`);
  }
  if (password !== password.trim()) {
    throw ApiError.badRequest(`${subject} must not start or end with spaces`);
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw ApiError.badRequest(
      `${subject} must contain at least one letter and one number`
    );
  }
  // Match the registration schema: a special character is required, otherwise
  // a user could register with a strong password and downgrade it here.
  if (!/[!@#$%^&*(),.?":{}|<>[\]\\/~`_+\-=|;]/.test(password)) {
    throw ApiError.badRequest(
      `${subject} must contain at least one special character`
    );
  }
};

/**
 * A valid bcrypt hash used only to burn roughly the same CPU time when an
 * email is not registered. Without it, login timing would reveal which
 * addresses have accounts.
 */
const DUMMY_PASSWORD_HASH =
  "$2a$12$WQz/yZlUmpGAkASxGndTqei3i5Amv8EyjoO/a9y2ZXEScS9h1WUF.";

/** Cryptographically strong 8-character backup codes (32-symbol alphabet). */
const BACKUP_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const generateBackupCode = (length = 8): string =>
  Array.from({ length }, () => {
    const byte = randomBytes(1)[0];
    return BACKUP_CODE_ALPHABET[byte % BACKUP_CODE_ALPHABET.length];
  }).join("");

export class AuthService {
  /**
   * Fetches the user by id, throwing a 404 when the user does not exist.
   * Pass an optional Prisma select shape to limit the returned columns.
   */
  private async requireUser(userId: string, message = "User not found", select?: Prisma.UserSelect) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select });
    if (!user) {
      throw ApiError.notFound(message);
    }
    return user;
  }

  async register(email: string, password: string, name: string) {
    const normalizedEmail = assertValidEmail(email, "A valid email address is required");
    const cleanName = typeof name === "string" ? name.trim() : "";
    if (!cleanName || cleanName.length > 80) {
      throw ApiError.badRequest("Name is required and cannot be empty");
    }
    if (/[\u0000-\u001f\u007f]/.test(cleanName)) {
      throw ApiError.badRequest("Name contains invalid characters");
    }
    assertStrongPassword(password, "Password");

    // Check if the provided email already exists in the system
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      throw ApiError.badRequest("Email already in use");
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    try {
      const user = await prisma.user.create({
        data: { email: normalizedEmail, passwordHash, name: cleanName },
        select: userSelect,
      });
      return user;
    } catch (error) {
      // Two concurrent registrations can both pass the pre-check; the unique
      // constraint is the real guard, so translate its failure into the same
      // friendly 400 instead of a generic conflict.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw ApiError.badRequest("Email already in use");
      }
      throw error;
    }
  }

  async login(email: string, password: string) {
    const normalizedEmail = assertValidEmail(email, "A valid email address is required for login");
    if (typeof password !== "string" || password.length === 0) {
      throw ApiError.badRequest("Password is required for login");
    }
    // Bound and screen the password before running bcrypt: an oversized or
    // control-character payload can never match a password registered under
    // the policy and would otherwise burn hashing CPU on every attempt.
    if (password.length > 128) {
      throw ApiError.badRequest("Password must not exceed 128 characters");
    }
    if (/[\u0000-\u001f\u007f]/.test(password)) {
      throw ApiError.badRequest("Password contains invalid characters");
    }
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    // Always run one bcrypt comparison, even for unknown emails, so response
    // timing does not disclose whether the account exists.
    const isMatch: boolean = await bcrypt.compare(
      password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH
    );
    if (!user || !isMatch) {
      throw ApiError.unauthorized("Invalid email or password");
    }

    const { passwordHash: _, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  async getMe(userId: string) {
    const user = await this.requireUser(userId, "User not found in the system", userSelect);

    // Ensure the user account hasn't been deactivated
    if (
      typeof user.email === "string" &&
      user.email.toLowerCase().endsWith("@deactivated.local")
    ) {
      throw ApiError.forbidden("Your account has been deactivated. Please contact support.");
    }

    return user;
  }

  async deleteAccount(userId: string) {
    await this.requireUser(userId, "User not found in the system");

    // Instead of hard deleting, we might want to deactivate or hard delete
    // based on business logic. Let's hard delete for compliance (e.g. GDPR).
    await prisma.user.delete({
      where: { id: userId },
    });

    return { deletedId: userId };
  }

  async updatePassword(userId: string, oldPassword: string, newPassword: string) {
    const user = await this.requireUser(userId);

    if (typeof oldPassword !== "string" || typeof newPassword !== "string") {
      throw ApiError.badRequest("Both old and new passwords are required");
    }

    const isMatch: boolean = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!isMatch) {
      throw ApiError.badRequest("Incorrect old password");
    }

    assertStrongPassword(newPassword);

    if (oldPassword === newPassword) {
      throw ApiError.badRequest("New password must be different from the current password");
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    return { success: true };
  }

  async updateEmail(userId: string, newEmail: string) {
    const user = await this.requireUser(userId);
    const normalizedEmail = assertValidEmail(newEmail, "A valid new email address is required");

    if (user.email === normalizedEmail) {
      throw ApiError.badRequest("New email must be different from current email");
    }

    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      throw ApiError.badRequest("Email already in use by another account");
    }
    
    try {
      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: { email: normalizedEmail },
        select: userSelect,
      });
      return updatedUser;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw ApiError.badRequest("Email already in use by another account");
      }
      throw error;
    }
  }

  async updateName(userId: string, newName: string) {
    const user = await this.requireUser(userId);
    const cleanName = typeof newName === "string" ? newName.trim() : "";
    if (!cleanName || cleanName.length > 80) {
      throw ApiError.badRequest("A valid new name is required");
    }
    if (/[\u0000-\u001f\u007f]/.test(cleanName)) {
      throw ApiError.badRequest("A valid new name is required");
    }

    if (user.name === cleanName) {
      throw ApiError.badRequest("New name must be different from current name");
    }
    
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: { name: cleanName },
      select: userSelect,
    });

    return updatedUser;
  }

  async getActiveSessions(userId: string, currentIp?: string) {
    // In a real app, you'd fetch from a Session table or Redis
    // We mock active sessions for the user's dashboard view here
    await this.requireUser(userId);

    const sessions = [
      {
        id: "sess_1",
        device: "MacBook Pro - Chrome",
        ipAddress: currentIp || "192.168.1.1",
        lastActive: new Date(),
        isCurrent: true,
        location: "San Francisco, CA"
      },
      {
        id: "sess_2",
        device: "iPhone 14 - Safari",
        ipAddress: "192.168.1.5",
        lastActive: daysAgo(2), // 2 days ago
        isCurrent: false,
        location: "San Francisco, CA"
      }
    ];

    return sessions;
  }

  async getLoginHistory(userId: string) {
    // In a real application, you would query an audit log or LoginHistory table.
    // We provide mock login history to support the frontend dashboard security view.
    await this.requireUser(userId);

    const history = [
      {
        id: "log_1",
        timestamp: new Date(),
        status: "SUCCESS",
        ipAddress: "192.168.1.1",
        device: "MacBook Pro - Chrome",
        location: "San Francisco, CA"
      },
      {
        id: "log_2",
        timestamp: daysAgo(1), // 1 day ago
        status: "SUCCESS",
        ipAddress: "192.168.1.5",
        device: "iPhone 14 - Safari",
        location: "San Francisco, CA"
      },
      {
        id: "log_3",
        timestamp: daysAgo(5), // 5 days ago
        status: "FAILED_ATTEMPT",
        ipAddress: "104.28.192.3",
        device: "Unknown Device - Firefox",
        location: "London, UK"
      }
    ];

    return history;
  }

  async registerDeviceFingerprint(userId: string, fingerprint: string, deviceName: string) {
    await this.requireUser(userId);

    const cleanFingerprint = typeof fingerprint === "string" ? fingerprint.trim() : "";
    const cleanDeviceName = typeof deviceName === "string" ? deviceName.trim() : "";
    if (
      !cleanFingerprint ||
      cleanFingerprint.length > 256 ||
      !cleanDeviceName ||
      cleanDeviceName.length > 120
    ) {
      throw ApiError.badRequest("Fingerprint and deviceName are required.");
    }

    // Mocking device registration. In a real app we'd save this to a Device table.
    // If the device is new, we might also trigger a "New Login Detected" email.
    const isNewDevice = true; // Simulating that it's always a new device for the mock.
    
    return {
      userId,
      deviceId: `dev_${cleanFingerprint.substring(0, 8)}`,
      deviceName: cleanDeviceName,
      registeredAt: new Date(),
      isNewDevice,
      message: isNewDevice ? "New device registered successfully. Security alert triggered if enabled." : "Device recognized."
    };
  }

  async initiateMfaSetup(userId: string) {
    const user = await this.requireUser(userId);

    // Mock generating a TOTP secret and provisioning URI
    const mockSecret = "JBSWY3DPEHPK3PXP";
    const appName = "JobPilotAI";
    const mockUri = `otpauth://totp/${appName}:${user.email}?secret=${mockSecret}&issuer=${appName}`;
    
    // In a real implementation, we would save this secret to the DB temporarily
    // until the user verifies it with a code.
    
    return {
      userId: user.id,
      email: user.email,
      mfaSecret: mockSecret,
      provisioningUri: mockUri,
      status: "PENDING_VERIFICATION",
      message: "Scan the QR code with your authenticator app and verify to complete setup."
    };
  }

  async verifyMfaSetup(userId: string, code: string) {
    const user = await this.requireUser(userId);

    if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
      throw ApiError.badRequest("Invalid TOTP code format");
    }

    // Mock verifying the code against a TOTP secret
    // In a real app we would use a library like 'otplib' and verify the code against the saved secret.
    if (code === "000000") {
      throw ApiError.badRequest("Verification failed. Invalid code.");
    }

    // On success, we would update the user record to enable MFA.
    return {
      userId: user.id,
      mfaEnabled: true,
      verifiedAt: new Date(),
      message: "Multi-factor authentication successfully enabled on your account."
    };
  }

  async generateBackupCodes(userId: string) {
    const user = await this.requireUser(userId);

    // Generate 10 random 8-character alphanumeric backup codes using a
    // cryptographic RNG; Math.random is predictable and unfit for recovery
    // credentials.
    const codes = Array.from({ length: 10 }, () => generateBackupCode());

    // In a real application, we would hash these codes (e.g. with bcrypt) and store them in the database
    // We only return the raw codes to the user once during this generation step.
    
    return {
      userId: user.id,
      message: "Backup codes generated. Please save these in a secure place. They will not be shown again.",
      codes,
      generatedAt: new Date()
    };
  }

  async initiatePasswordlessLogin(email: string) {
    const normalizedEmail = assertValidEmail(email, "A valid email address is required");
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      // Return a generic message even if user is not found to prevent email enumeration
      return {
        message: "If an account with this email exists, a magic link has been sent to it.",
        expiresIn: "15 minutes"
      };
    }

    // Magic-link tokens are credentials: generate them from a CSPRNG instead
    // of Math.random, whose output is predictable.
    const mockMagicToken = randomBytes(32).toString("hex");
    
    // In a real application, we would save the token hash with an expiration time to the database
    // and send an email using an email provider like SendGrid or AWS SES.
    
    return {
      message: "If an account with this email exists, a magic link has been sent to it.",
      mockLinkForTesting: `https://jobpilot.ai/auth/verify-magic-link?token=${mockMagicToken}&email=${encodeURIComponent(user.email)}`,
      expiresIn: "15 minutes"
    };
  }

  async initiateSmsTwoFactor(userId: string, phoneNumber: string) {
    const user = await this.requireUser(userId);

    const cleanPhone = typeof phoneNumber === "string" ? phoneNumber.trim() : "";
    const digitCount = (cleanPhone.match(/\d/g) ?? []).length;
    if (
      cleanPhone.length < 10 ||
      cleanPhone.length > 20 ||
      !/^\+?[0-9 ()\-.]+$/.test(cleanPhone) ||
      digitCount < 7 ||
      digitCount > 15
    ) {
      throw ApiError.badRequest("A valid phone number is required for SMS 2FA");
    }

    // Mock generating a 6-digit numeric code with a cryptographic RNG so the
    // value is not predictable from Math.random state.
    const smsCode = String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));

    // In a real application, we would use an SMS provider like Twilio, AWS SNS, or Plivo
    // to send `smsCode` to `phoneNumber`. We would also store the code in a cache (like Redis)
    // with a short expiration time (e.g. 5 minutes) against the user's ID.
    
    return {
      userId: user.id,
      phoneNumberPreview: `+** *******${cleanPhone.slice(-4)}`,
      mockSmsCodeSent: smsCode, // Returning for testing purposes
      expiresIn: "5 minutes",
      message: "SMS verification code sent successfully. Please check your messages."
    };
  }

  async getLoginStreak(userId: string) {
    const user = await this.requireUser(userId);

    // In a real application, we would query the login history table
    // For this mock, we'll return a dynamic streak based on the user's creation date
    const accountAgeDays = elapsedDays(user.createdAt);
    
    // Simulate a streak that is somewhat believable based on account age
    const currentStreak = Math.min(accountAgeDays, randInt(1, 7));
    const longestStreak = Math.max(currentStreak, Math.min(accountAgeDays, 14));
    
    const today = new Date();
    const lastLogin = new Date(today.getTime() - (Math.random() > 0.5 ? 0 : MS_PER_DAY)); // Either today or yesterday
    
    const isStreakActive = lastLogin.toDateString() === today.toDateString();

    return {
      userId,
      currentStreak,
      longestStreak,
      lastLoginDate: lastLogin.toISOString(),
      isStreakActive,
      message: isStreakActive ? `You're on a ${currentStreak}-day streak! Keep it up!` : "Login today to keep your streak alive!"
    };
  }

  async revokeSession(userId: string, sessionId: string) {
    await this.requireUser(userId);

    const cleanSessionId = typeof sessionId === "string" ? sessionId.trim() : "";
    if (!cleanSessionId) {
      throw ApiError.badRequest("Session ID is required to revoke a session.");
    }

    // In a real application, we would lookup the session in the DB or Redis
    // and delete or invalidate it. If the session belongs to a different user,
    // we would throw an unauthorized error.
    
    // Mocking the revocation process
    const mockActiveSessions = ["sess_1", "sess_2", "sess_3"];
    
    if (!mockActiveSessions.includes(cleanSessionId)) {
      throw ApiError.notFound("Session not found or already inactive.");
    }

    return {
      userId,
      revokedSessionId: cleanSessionId,
      revokedAt: new Date(),
      message: "Session revoked successfully. The device has been logged out."
    };
  }

  async exportUserData(userId: string) {
    const user = await this.requireUser(userId, "User not found", {
      id: true,
      email: true,
      name: true,
      createdAt: true,
    });

    const resumes = await prisma.resume.findMany({
      where: { userId },
      select: { id: true, fileName: true, isPrimary: true, createdAt: true }
    });

    const applications = await prisma.jobApplication.findMany({
      where: { userId },
      select: { id: true, companyName: true, role: true, status: true, appliedDate: true }
    });

    return {
      userInfo: user,
      resumes,
      applications,
      exportedAt: new Date().toISOString()
    };
  }

  async getUserSecurityScore(userId: string) {
    const user = await this.requireUser(userId);

    // Check password age (mocking that we check if it was updated recently)
    const passwordAgeDays = Math.floor((Date.now() - user.updatedAt.getTime()) / MS_PER_DAY);
    const passwordRecent = passwordAgeDays <= 90;
    const hasMfa = false; // In reality we'd check a field on the user model

    const checks = [
      {
        passed: passwordRecent,
        score: 20,
        recommendation: "Consider updating your password, it hasn't been changed in over 90 days.",
      },
      {
        passed: hasMfa,
        score: 30,
        recommendation: "Enable Two-Factor Authentication (2FA) to heavily secure your account.",
      },
    ];

    let score = 50; // base score
    const recommendations: string[] = [];

    for (const check of checks) {
      if (check.passed) {
        score += check.score;
      } else {
        recommendations.push(check.recommendation);
      }
    }

    return {
      userId,
      securityScore: score,
      rating: score >= 80 ? "Excellent" : score >= 60 ? "Fair" : "Needs Improvement",
      recommendations
    };
  }

  async trustDevice(userId: string, deviceId: string, deviceName: string) {
    await this.requireUser(userId);

    const cleanDeviceId = typeof deviceId === "string" ? deviceId.trim() : "";
    if (!cleanDeviceId) {
      throw ApiError.badRequest("Device ID is required to trust a device.");
    }
    const cleanDeviceName = typeof deviceName === "string" ? deviceName.trim() : "";
    const displayName = cleanDeviceName || "Unknown Device";

    // Since we don't have a TrustedDevice model, we'll mock saving it to the database
    // by returning a structured success response. In a real scenario we'd insert this
    // into a trusted_devices table linked to the userId.

    return {
      userId,
      deviceId: cleanDeviceId,
      deviceName: displayName,
      trustedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 30 * MS_PER_DAY).toISOString(), // 30 days
      message: `Device ${displayName} has been trusted for 30 days. You will not be prompted for 2FA on this device.`
    };
  }

  async getProfileCompleteness(userId: string) {
    const user = await this.requireUser(userId);

    // Since our prisma schema only has basic fields, we mock Bio and Location
    // as always missing to simulate a real profile completeness check.
    const fields: { label: string; present: boolean }[] = [
      { label: "Name", present: !!user.name && user.name.trim().length > 0 },
      { label: "Email", present: !!user.email && user.email.trim().length > 0 },
      { label: "Bio", present: false },
      { label: "Location", present: false },
    ];

    const score = fields.reduce(
      (total, field) => (field.present ? total + 25 : total),
      0
    );

    const missingFields = fields
      .filter(field => !field.present)
      .map(field => field.label);

    return {
      userId,
      completenessScore: score,
      missingFields,
      message: score === 100 ? "Your profile is fully complete!" : "Complete your profile to stand out more to recruiters."
    };
  }

  async verifyEmailDomain(email: string) {
    // Normalize and validate first so non-strings, surrounding whitespace,
    // control characters, and malformed addresses are rejected consistently
    // instead of crashing or being reported as verified.
    const normalizedEmail = assertValidEmail(email, "Invalid email format");
    const [localPart, rawDomain] = normalizedEmail.split("@");
    if (!localPart || !rawDomain) {
      throw ApiError.badRequest("Invalid email format");
    }

    const domain = rawDomain.toLowerCase();
    
    // Mock list of known disposable email domains
    const disposableDomains = [
      "tempmail.com",
      "guerrillamail.com",
      "10minutemail.com",
      "mailinator.com",
      "yopmail.com",
      "dispostable.com"
    ];

    if (disposableDomains.includes(domain)) {
      return {
        email: normalizedEmail,
        domain,
        isDisposable: true,
        isValid: false,
        message: "Disposable email addresses are not allowed for registration."
      };
    }

    // In a real application, you might do a DNS MX record lookup here
    // e.g. using `dns.resolveMx(domain, ...)`
    
    return {
      email: normalizedEmail,
      domain,
      isDisposable: false,
      isValid: true,
      message: "Email domain verified successfully."
    };
  }

  async toggleTwoFactorAuth(userId: string, enable: boolean) {
    await this.requireUser(userId);

    // We don't have is2FAEnabled in Prisma, so we'll mock it like we mock other MFA setup.
    // In a real app we'd update `user.is2FAEnabled`.

    return {
      userId,
      is2FAEnabled: enable,
      updatedAt: new Date().toISOString(),
      message: enable ? "Two-factor authentication has been enabled." : "Two-factor authentication has been disabled."
    };
  }

  async verifySessionHealth(userId: string) {
    // In a real application, lastLoginAt and isEmailVerified would be fetched from the database.
    // For this mock, we'll fetch the user and simulate these fields based on createdAt/updatedAt.
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { 
        id: true, 
        createdAt: true,
        updatedAt: true
      }
    });

    if (!user) {
      throw ApiError.unauthorized("User session is invalid or user no longer exists");
    }

    // Determine session health based on mock last login time
    const now = new Date();
    const daysSinceLogin = Math.floor((now.getTime() - user.updatedAt.getTime()) / MS_PER_DAY);
    
    // We mock email verification as true for older accounts and false for new ones
    const isEmailVerified = (now.getTime() - user.createdAt.getTime()) > MS_PER_DAY;

    let healthStatus = "HEALTHY";
    let message = "Session is secure and active.";
    let requiresAction = false;

    if (daysSinceLogin > 14) {
      healthStatus = "WARNING";
      message = "Session is active but it has been over 14 days since your last full login. You may need to re-authenticate soon.";
    }

    if (!isEmailVerified) {
      healthStatus = "AT_RISK";
      message = "Your email address is unverified, which limits account recovery options.";
      requiresAction = true;
    }

    return {
      userId,
      healthStatus,
      daysSinceLogin,
      requiresAction,
      message,
      checkedAt: now.toISOString()
    };
  }

  async revokeOtherSessions(userId: string, currentSessionId: string) {
    await this.requireUser(userId);

    const cleanSessionId = typeof currentSessionId === "string" ? currentSessionId.trim() : "";
    if (!cleanSessionId) {
      throw ApiError.badRequest("Current session ID is required to revoke other sessions.");
    }

    // In a real application we would look up all sessions for this user 
    // and delete or invalidate all of them except the one matching currentSessionId.

    return {
      userId,
      retainedSessionId: cleanSessionId,
      revokedAt: new Date(),
      message: "All other active sessions have been revoked successfully."
    };
  }

  async terminateIdleSessions(userId: string, idleThresholdMinutes: number = 60) {
    await this.requireUser(userId);

    if (
      !Number.isFinite(idleThresholdMinutes) ||
      !Number.isInteger(idleThresholdMinutes) ||
      idleThresholdMinutes < 5
    ) {
      throw ApiError.badRequest("Idle threshold must be at least 5 minutes.");
    }
    if (idleThresholdMinutes > 525600) {
      throw ApiError.badRequest("Idle threshold must not exceed 525600 minutes.");
    }

    // In a real application, we would look up sessions that have a lastActive time
    // older than the threshold and revoke them.
    const thresholdTime = new Date(Date.now() - idleThresholdMinutes * MS_PER_MINUTE);
    
    // Mocking the termination process
    const terminatedCount = randInt(0, 2); // 0-2 sessions terminated

    return {
      userId,
      terminatedCount,
      idleThresholdMinutes,
      terminatedBefore: thresholdTime.toISOString(),
      message: `${terminatedCount} idle session(s) terminated successfully.`
    };
  }

  async revokeAllSessions(userId: string) {
    await this.requireUser(userId);

    // In a real application, we would delete all active sessions from the DB/Redis 
    // for this user.
    
    // Mock the revocation process
    const mockRevokedCount = randInt(1, 5); // 1-5 sessions

    return {
      userId,
      revokedCount: mockRevokedCount,
      revokedAt: new Date().toISOString(),
      message: `Successfully revoked all ${mockRevokedCount} active session(s) across all devices.`
    };
  }

  async getAccountSecurityAudit(userId: string) {
    const user = await this.requireUser(userId);

    // Mocking an audit of the user's account security posture
    const issues = [];
    const passed = [];
    
    // Check MFA
    const hasMfa = false; // Mock
    if (hasMfa) {
      passed.push({ check: "Two-Factor Authentication", detail: "MFA is enabled on your account." });
    } else {
      issues.push({ severity: "HIGH", check: "Two-Factor Authentication", detail: "MFA is not enabled. We highly recommend enabling it." });
    }

    // Check Password Age
    const passwordAgeDays = Math.floor((Date.now() - user.updatedAt.getTime()) / MS_PER_DAY);
    if (passwordAgeDays > 90) {
      issues.push({ severity: "MEDIUM", check: "Password Age", detail: `Your password hasn't been changed in ${passwordAgeDays} days.` });
    } else {
      passed.push({ check: "Password Age", detail: "Your password was updated recently." });
    }

    // Check Active Sessions
    const activeSessions = 3; // Mock
    if (activeSessions > 5) {
      issues.push({ severity: "LOW", check: "Active Sessions", detail: `You have ${activeSessions} active sessions. Review your devices.` });
    } else {
      passed.push({ check: "Active Sessions", detail: `You have a safe number of active sessions (${activeSessions}).` });
    }

    const { high, medium } = issues.reduce(
      (acc, issue) => {
        if (issue.severity === "HIGH") acc.high += 1;
        else if (issue.severity === "MEDIUM") acc.medium += 1;
        return acc;
      },
      { high: 0, medium: 0 }
    );

    const auditScore = clampNumber(100 - high * 40 - medium * 20, 0, 100);

    return {
      userId,
      auditScore,
      issuesCount: issues.length,
      issues,
      passed,
      generatedAt: new Date().toISOString()
    };
  }

  async getEmailAliases(userId: string) {
    const user = await this.requireUser(userId);

    // In a real application, we would query a UserEmailAlias table.
    // For this mock, we will return a mock set of aliases.
    return {
      userId,
      primaryEmail: user.email,
      aliases: [
        { email: `alt1_${user.email}`, isVerified: true, addedAt: new Date(Date.now() - 1000000000) },
        { email: `alt2_${user.email}`, isVerified: false, addedAt: new Date() }
      ],
      message: "Email aliases retrieved successfully."
    };
  }

  async addEmailAlias(userId: string, aliasEmail: string) {
    await this.requireUser(userId);

    const cleanAlias = assertValidEmail(aliasEmail, "A valid alias email is required");

    // In a real application we would check if this alias is already in use
    // globally, and then insert it unverified into a UserEmailAlias table.
    
    return {
      userId,
      addedAlias: cleanAlias,
      isVerified: false,
      message: `Verification email sent to ${cleanAlias}. Please verify to start using this alias.`
    };
  }

  async removeEmailAlias(userId: string, aliasEmail: string) {
    await this.requireUser(userId);

    const cleanAlias = assertValidEmail(aliasEmail, "Alias email is required to remove it");

    // In a real application we would delete the alias from the UserEmailAlias table.
    
    return {
      userId,
      removedAlias: cleanAlias,
      message: `Alias ${cleanAlias} has been successfully removed.`
    };
  }

  async getTrustedDevices(userId: string) {
    await this.requireUser(userId);

    // In a real application, we would query the TrustedDevice table
    // For this mock, we will return some mock data
    const devices = [
      {
        deviceId: "dev_9x8c7b6a",
        deviceName: "MacBook Pro - Chrome",
        trustedAt: new Date(Date.now() - 15 * MS_PER_DAY), // 15 days ago
        expiresAt: new Date(Date.now() + 15 * MS_PER_DAY), // expires in 15 days
        isCurrentDevice: true
      },
      {
        deviceId: "dev_1a2b3c4d",
        deviceName: "iPhone 14 - Safari",
        trustedAt: new Date(Date.now() - 5 * MS_PER_DAY), // 5 days ago
        expiresAt: new Date(Date.now() + 25 * MS_PER_DAY), // expires in 25 days
        isCurrentDevice: false
      }
    ];

    return {
      userId,
      totalTrustedDevices: devices.length,
      devices,
      message: "Trusted devices fetched successfully."
    };
  }

  async getSessionMapCoordinates(userId: string) {
    await this.requireUser(userId);

    // Mock coordinates for active sessions to display on a map
    return {
      userId,
      coordinates: [
        {
          sessionId: "sess_1",
          lat: 37.7749,
          lng: -122.4194,
          location: "San Francisco, CA",
          device: "MacBook Pro - Chrome"
        },
        {
          sessionId: "sess_2",
          lat: 40.7128,
          lng: -74.0060,
          location: "New York, NY",
          device: "iPhone 14 - Safari"
        }
      ],
      message: "Session coordinates fetched successfully."
    };
  }

  async registerDeviceLocation(userId: string, deviceId: string, locationData: { lat: number, lng: number, name: string }) {
    await this.requireUser(userId);

    const cleanDeviceId = typeof deviceId === "string" ? deviceId.trim() : "";
    const locationName = typeof locationData?.name === "string" ? locationData.name.trim() : "";
    const lat = locationData?.lat;
    const lng = locationData?.lng;
    if (
      !cleanDeviceId ||
      typeof lat !== "number" ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      typeof lng !== "number" ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180 ||
      !locationName ||
      locationName.length > 120
    ) {
      throw ApiError.badRequest("Device ID and valid locationData (lat, lng, name) are required");
    }

    // In a real application, we would store this in a DeviceLocation table linked to the deviceId
    // Mocking the successful storage of location for the device
    return {
      userId,
      deviceId: cleanDeviceId,
      location: locationName,
      coordinates: { lat, lng },
      registeredAt: new Date().toISOString(),
      message: "Device location registered successfully for security monitoring."
    };
  }

  async renameTrustedDevice(userId: string, deviceId: string, newName: string) {
    await this.requireUser(userId);

    const cleanDeviceId = typeof deviceId === "string" ? deviceId.trim() : "";
    const cleanName = typeof newName === "string" ? newName.trim() : "";
    if (!cleanDeviceId) throw ApiError.badRequest("Device ID is required");
    if (!cleanName || cleanName.length > 80) throw ApiError.badRequest("New device name is required");

    // In a real application, we would update the Device table record for this deviceId
    return {
      userId,
      deviceId: cleanDeviceId,
      newName: cleanName,
      updatedAt: new Date().toISOString(),
      message: `Device successfully renamed to "${cleanName}".`
    };
  }

  async requirePasswordReset(adminId: string, targetUserId: string, reason: string) {
    await this.requireUser(adminId);
    
    // In a real application, we would verify adminId has admin role privileges
    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) throw ApiError.notFound("Target user not found");

    const cleanReason = typeof reason === "string" ? reason.trim() : "";
    if (!cleanReason) {
      throw ApiError.badRequest("A reason must be provided for forcing a password reset.");
    }
    if (cleanReason.length > 500) {
      throw ApiError.badRequest("Reason must not exceed 500 characters.");
    }

    // Since we don't have a direct "requiresPasswordReset" column in the current mock schema,
    // we simulate the action that would log the user out and set the flag.
    const resetToken = randomBytes(32).toString("hex");

    return {
      targetUserId,
      reason: cleanReason,
      resetTokenGenerated: true,
      action: "forced_password_reset",
      timestamp: new Date().toISOString(),
      message: "User account has been flagged. They will be required to reset their password on their next login attempt."
    };
  }

  async requireTwoFactorSetup(adminId: string, targetUserId: string, reason: string) {
    const admin = await prisma.user.findUnique({ where: { id: adminId } });
    if (!admin) {
      throw ApiError.forbidden("Only administrators can force 2FA setup");
    }

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) throw ApiError.notFound("Target user not found");

    const cleanReason = typeof reason === "string" ? reason.trim() : "";
    if (!cleanReason) {
      throw ApiError.badRequest("A reason must be provided for forcing 2FA setup.");
    }
    if (cleanReason.length > 500) {
      throw ApiError.badRequest("Reason must not exceed 500 characters.");
    }

    // In a real application, you'd set a flag on the user model like `requires2FASetup: true`
    // and invalidate their current sessions so they are prompted on next login.
    
    return {
      targetUserId,
      reason: cleanReason,
      action: "forced_2fa_setup",
      timestamp: new Date().toISOString(),
      message: `User ${targetUser.email} has been flagged to configure Two-Factor Authentication on their next login.`
    };
  }

  async checkPasswordStrength(password: string) {
    if (typeof password !== "string" || password.length === 0) {
      throw ApiError.badRequest("Password must be provided for strength checking.");
    }

    let score = 0;
    const suggestions: string[] = [];

    // Length check
    if (password.length >= 8) {
      score += 20;
    } else {
      suggestions.push("Increase length to at least 8 characters.");
    }
    if (password.length >= 12) score += 10;

    // Uppercase check
    if (/[A-Z]/.test(password)) {
      score += 20;
    } else {
      suggestions.push("Include at least one uppercase letter.");
    }

    // Lowercase check
    if (/[a-z]/.test(password)) {
      score += 20;
    } else {
      suggestions.push("Include at least one lowercase letter.");
    }

    // Number check
    if (/[0-9]/.test(password)) {
      score += 15;
    } else {
      suggestions.push("Include at least one number.");
    }

    // Special character check
    if (/[^A-Za-z0-9]/.test(password)) {
      score += 15;
    } else {
      suggestions.push("Include at least one special character (e.g., !@#$%^&*).");
    }

    let strength = "Weak";
    if (score >= 80) strength = "Strong";
    else if (score >= 50) strength = "Moderate";

    return {
      score,
      strength,
      suggestions,
      isValid: score >= 50
    };
  }



  async checkPasswordBreach(password: string) {
    if (typeof password !== "string" || password.length === 0) {
      throw ApiError.badRequest("Password is required for breach check.");
    }

    // This is a mock implementation. In a real app, you would hash the password
    // using SHA-1, take the first 5 characters of the hash, and query the 
    // HaveIBeenPwned API (https://api.pwnedpasswords.com/range/{prefix}).
    
    // Simulate API call latency
    await new Promise(resolve => setTimeout(resolve, 500));

    // Simple mock logic: passwords shorter than 8 characters or 
    // containing common words are flagged as breached.
    const commonPasswords = ["password", "123456", "qwerty", "admin", "letmein"];
    const isCommon = commonPasswords.some(cp => password.toLowerCase().includes(cp));
    
    const isBreached = password.length < 8 || isCommon;
    const mockBreachCount = isBreached ? Math.floor(Math.random() * 10000) + 1 : 0;

    return {
      breached: isBreached,
      occurrences: mockBreachCount,
      recommendation: isBreached 
        ? "This password has been seen in data breaches. Please choose a different, unique password."
        : "Good news! This password was not found in any known data breaches.",
      checkedAt: new Date().toISOString()
    };
  }

  async analyzeAuthenticationPatterns(userId: string) {
    await this.requireUser(userId);

    // In a real application, we would query the database for the user's login history.
    // Here we simulate the analysis for demonstration purposes.

    const simulatedLogins = Math.floor(Math.random() * 50) + 10; // Between 10 and 60 logins
    const unusualTimes = Math.random() > 0.7;
    const unusualLocations = Math.random() > 0.8;

    let riskLevel = "Low";
    const findings = [];

    if (unusualTimes) {
      riskLevel = "Medium";
      findings.push("Several logins occurred between 2:00 AM and 5:00 AM local time.");
    }

    if (unusualLocations) {
      riskLevel = "High";
      findings.push("Logins detected from unrecognized IP addresses in foreign countries.");
    }

    if (findings.length === 0) {
      findings.push("Your login patterns are consistent and secure.");
    }

    return {
      userId,
      totalRecentLogins: simulatedLogins,
      riskLevel,
      findings,
      recommendation: riskLevel !== "Low" 
        ? "Consider enabling Two-Factor Authentication (2FA) and reviewing your active sessions." 
        : "Keep up the good security practices.",
      analyzedAt: new Date().toISOString()
    };
  }

  async analyzePasswordAge(userId: string) {
    const user = await this.requireUser(userId);

    // In a real application, we would track when the password was last updated.
    // Assuming createdAt is the last password change for this mock, or generate a random age.
    const now = new Date();
    const lastChanged = user.createdAt;
    const daysOld = Math.floor((now.getTime() - lastChanged.getTime()) / MS_PER_DAY);
    
    const maxAge = 90; // Recommend changing every 90 days
    const needsChange = daysOld > maxAge;

    let recommendation = "";
    if (needsChange) {
      recommendation = `Your password is ${daysOld} days old. We recommend changing it every ${maxAge} days to maintain account security.`;
    } else {
      recommendation = `Your password was changed ${daysOld} days ago. It is still within the recommended ${maxAge}-day lifespan.`;
    }

    return {
      userId,
      passwordAgeDays: daysOld,
      needsChange,
      recommendation,
      analyzedAt: now.toISOString()
    };
  }

  async checkPasswordResetFlag(userId: string) {
    const user = await this.requireUser(userId, "User not found", {
      id: true,
      email: true,
    });

    // Mock logic to simulate some users needing a reset due to policy
    // We'll deterministically flag users with odd-length IDs for demonstration.
    const requiresReset = user.id.length % 2 !== 0;

    return {
      userId,
      requiresReset,
      message: requiresReset 
        ? "Your account has been flagged for a mandatory password reset due to a recent security policy update. Please update your password immediately."
        : "Your account is not flagged for a mandatory password reset.",
      checkedAt: new Date().toISOString()
    };
  }

  async triggerPasswordReset(adminId: string, targetUserId: string) {
    // In a real application, we would check if the adminId belongs to an admin
    // For this mock, we assume they are an admin.

    const targetUser = await this.requireUser(targetUserId, "Target user not found", {
      id: true,
      email: true,
    });

    // Mock the action of setting a flag in the DB
    // e.g., await prisma.user.update({ where: { id: targetUserId }, data: { requiresPasswordReset: true } });

    return {
      adminId,
      targetUserId,
      targetUserEmail: targetUser.email,
      success: true,
      message: `Successfully flagged user ${targetUser.email} for a mandatory password reset.`,
      triggeredAt: new Date().toISOString()
    };
  }

  async enforceSessionTimeout(adminId: string, targetUserId: string) {
    const targetUser = await this.requireUser(targetUserId, "Target user not found", {
      id: true,
      email: true,
    });

    // Mock DB update
    return {
      adminId,
      targetUserId,
      success: true,
      message: `Successfully enforced session timeout for user ${targetUser.email}.`,
      enforcedAt: new Date().toISOString()
    };
  }

  private classifyDevice(device: string): "mobile" | "desktop" | "tablet" | "unknown" {
    const name = device.toLowerCase();
    if (/(iphone|android|pixel|galaxy|mobile)/.test(name)) return "mobile";
    if (/(ipad|tablet|pad)/.test(name)) return "tablet";
    if (/(macbook|imac|laptop|windows|linux|chromebook|desktop)/.test(name)) return "desktop";
    return "unknown";
  }

  async getDeviceUsageReport(userId: string) {
    const [sessions, history] = await Promise.all([
      this.getActiveSessions(userId),
      this.getLoginHistory(userId),
    ]);

    const devices = [...sessions.map((s) => s.device), ...history.map((h) => h.device)];
    const byCategory: Record<string, number> = { mobile: 0, desktop: 0, tablet: 0, unknown: 0 };
    for (const device of devices) {
      byCategory[this.classifyDevice(device)] += 1;
    }

    const uniqueNames = Array.from(new Set(devices));
    const primaryCategory = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0][0];

    return {
      userId,
      totalSessions: sessions.length,
      totalLoginEvents: history.length,
      uniqueDevices: uniqueNames.length,
      devicesByCategory: byCategory,
      primaryCategory,
      message: `Most of your ${devices.length} recorded sign-ins come from ${primaryCategory} devices.`,
      generatedAt: new Date().toISOString()
    };
  }

  async getAccountActivityDigest(userId: string) {
    const history = await this.getLoginHistory(userId);

    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const byDay: Record<string, { total: number; successful: number; failed: number }> = {};
    for (const day of dayNames) {
      byDay[day] = { total: 0, successful: 0, failed: 0 };
    }

    let successful = 0;
    let failed = 0;
    for (const event of history) {
      const day = dayNames[event.timestamp.getDay()];
      byDay[day].total += 1;
      if (event.status === "SUCCESS") {
        byDay[day].successful += 1;
        successful += 1;
      } else {
        byDay[day].failed += 1;
        failed += 1;
      }
    }

    const busiestDay = Object.entries(byDay).sort((a, b) => b[1].total - a[1].total)[0][0];
    const successRate = history.length > 0 ? Math.round((successful / history.length) * 100) : 0;

    return {
      userId,
      totalEvents: history.length,
      successfulLogins: successful,
      failedLogins: failed,
      successRate,
      busiestDay,
      activityByDay: byDay,
      message: failed > 0
        ? `${failed} failed login attempt(s) detected across your history — review unfamiliar locations.`
        : `All ${successful} recorded sign-ins succeeded. Your busiest day is ${busiestDay}.`,
      generatedAt: new Date().toISOString()
    };
  }

  async getPasswordExpiryReminder(userId: string, rotationDays: number = 90) {
    if (
      !Number.isFinite(rotationDays) ||
      !Number.isInteger(rotationDays) ||
      rotationDays < 1
    ) {
      throw ApiError.badRequest("rotationDays must be a positive number.");
    }

    const user = await this.requireUser(userId, "User not found", {
      id: true,
      email: true,
      updatedAt: true,
    });

    const daysSinceUpdate = elapsedDays(user.updatedAt);
    const daysRemaining = rotationDays - daysSinceUpdate;
    const dueSoon = daysRemaining <= 14;

    return {
      userId,
      rotationDays,
      daysSincePasswordUpdate: daysSinceUpdate,
      daysRemaining: Math.max(daysRemaining, 0),
      dueSoon,
      expired: daysRemaining <= 0,
      message: daysRemaining <= 0
        ? "Your password is past the rotation window — update it now."
        : dueSoon
          ? `Password rotation due in ${daysRemaining} day(s). Schedule the change this week.`
          : `Password is healthy — next rotation due in ${daysRemaining} day(s).`,
      checkedAt: new Date().toISOString()
    };
  }

  async auditSessionGeoAnomalies(userId: string) {
    const [sessions, history] = await Promise.all([
      this.getActiveSessions(userId),
      this.getLoginHistory(userId),
    ]);

    const locationCounts = new Map<string, number>();
    for (const event of history) {
      locationCounts.set(event.location, (locationCounts.get(event.location) ?? 0) + 1);
    }

    const sortedLocations = Array.from(locationCounts.entries()).sort((a, b) => b[1] - a[1]);
    const homeLocation = sortedLocations[0]?.[0] ?? null;

    const anomalies = history.filter((event) => homeLocation && event.location !== homeLocation);
    const riskyIps = Array.from(new Set(anomalies.filter((a) => a.status === "FAILED_ATTEMPT").map((a) => a.ipAddress)));

    return {
      userId,
      homeLocation,
      knownLocations: sortedLocations.map(([location, logins]) => ({ location, logins })),
      activeSessionLocations: Array.from(new Set(sessions.map((s) => s.location))),
      anomalousLogins: anomalies.map((a) => ({
        timestamp: a.timestamp.toISOString(),
        location: a.location,
        device: a.device,
        status: a.status,
      })),
      flaggedIpAddresses: riskyIps,
      message: anomalies.length === 0
        ? "Every recorded sign-in came from your primary location — nothing to flag."
        : `${anomalies.length} sign-in(s) came from locations other than ${homeLocation}. Review anything unfamiliar.`,
      auditedAt: new Date().toISOString()
    };
  }

  async getBackupCodeUsageReport(userId: string) {
    const user = await this.requireUser(userId);

    // No backup-code table exists yet, so derive a stable usage picture
    // from the user id and account age instead of random values.
    const TOTAL_CODES = 10;
    const codeSeed = [...userId].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    const daysSinceCreation = elapsedDays(user.createdAt);

    const usedCount = codeSeed % Math.min(TOTAL_CODES, Math.max(daysSinceCreation, 1) + 1);
    const remainingCount = TOTAL_CODES - usedCount;

    const usedAtOffsets: number[] = [];
    for (let i = 0; i < usedCount; i += 1) {
      usedAtOffsets.push(((codeSeed + i * 37) % 90) + 1);
    }

    const riskLevel = remainingCount <= 2 ? "high" : remainingCount <= 5 ? "medium" : "low";

    return {
      userId,
      totalCodes: TOTAL_CODES,
      usedCodes: usedCount,
      remainingCodes: remainingCount,
      usedOnDaysAgo: usedAtOffsets.sort((a, b) => a - b),
      riskLevel,
      message: remainingCount <= 2
        ? `Only ${remainingCount} backup code(s) left — regenerate a fresh set before you lose access.`
        : `${remainingCount} of ${TOTAL_CODES} backup codes still unused. Safe for now.`,
      reportedAt: new Date().toISOString()
    };
  }

  async getSignInPatternReport(userId: string) {
    const history = await this.getLoginHistory(userId);

    const BANDS = [
      { band: "early_morning", label: "00:00–05:59", test: (h: number) => h < 6 },
      { band: "morning", label: "06:00–11:59", test: (h: number) => h >= 6 && h < 12 },
      { band: "afternoon", label: "12:00–17:59", test: (h: number) => h >= 12 && h < 18 },
      { band: "evening", label: "18:00–23:59", test: (h: number) => h >= 18 },
    ];

    const counts: Record<string, number> = {};
    for (const entry of BANDS) counts[entry.band] = 0;

    let failedOutsideBusinessHours = 0;
    for (const login of history) {
      const hour = login.timestamp.getHours();
      const band = BANDS.find((entry) => entry.test(hour));
      if (band) counts[band.band] += 1;
      if (login.status !== "SUCCESS" && hour >= 22) failedOutsideBusinessHours += 1;
    }

    const total = history.length;
    const dominant = BANDS.reduce((max, entry) => (counts[entry.band] > counts[max.band] ? entry : max), BANDS[0]);
    const nightOwlShare = total === 0 ? 0 : Math.round((counts.early_morning / total) * 100);

    return {
      userId,
      loginsAnalyzed: total,
      bandCounts: counts,
      dominantBand: dominant.band,
      dominantLabel: dominant.label,
      nightOwlSharePercent: nightOwlShare,
      suspiciousLateNightFailures: failedOutsideBusinessHours,
      message: failedOutsideBusinessHours > 0
        ? `${failedOutsideBusinessHours} failed sign-in(s) after 22:00 — worth reviewing even if the pattern looks normal.`
        : `You mostly sign in between ${dominant.label}${nightOwlShare > 25 ? ", with a notable late-night tail" : ""}.`,
      analyzedAt: new Date().toISOString()
    };
  }

  async getAccountSecurityChecklist(userId: string) {
    const user = await this.requireUser(userId, "User not found", {
      id: true,
      email: true,
      updatedAt: true,
      createdAt: true,
    });

    const items = [
      {
        id: "email_verified",
        label: "Email Address Validated",
        completed: Boolean(user.email && user.email.includes("@")),
        severity: "critical",
      },
      {
        id: "profile_setup",
        label: "Profile Account Created",
        completed: Boolean(user.id),
        severity: "high",
      },
      {
        id: "password_updated",
        label: "Password Rotated Recently",
        completed: (Date.now() - user.updatedAt.getTime()) < 90 * MS_PER_DAY,
        severity: "medium",
      },
    ];

    const completedCount = items.filter((i) => i.completed).length;
    const score = Math.round((completedCount / items.length) * 100);

    return {
      userId,
      checklistScore: score,
      items,
      message: score === 100
        ? "All security recommendations are satisfied."
        : `${items.length - completedCount} security recommendation(s) pending for your account.`,
      evaluatedAt: new Date().toISOString(),
    };
  }
}

import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { ApiError } from "../utils/ApiError";

export interface AuthenticatedRequest extends Request {
  user: { id: string };
}

/** Seconds of remaining token lifetime that trigger the expiring-soon header. */
const TOKEN_EXPIRY_WARNING_SECONDS = 60 * 60;

/** Upper bound for a bearer credential; anything larger is rejected unparsed. */
const MAX_BEARER_TOKEN_LENGTH = 8192;

/** True when a token expires within the client-warning window. */
export const isTokenExpiringSoon = (
  exp: number | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean => {
  if (typeof exp !== "number" || !Number.isFinite(exp)) return false;
  return exp - nowSeconds < TOKEN_EXPIRY_WARNING_SECONDS;
};

/**
 * Returns the authenticated user's id from an Express request.
 * Throws a 401 ApiError when the request has no authenticated user, so
 * handlers can assume a valid id instead of re-checking for null/undefined.
 * Callers should only use this within routes protected by `authenticate`.
 */
export const getUserId = (req: Request): string => {
  const rawUserId = (req as AuthenticatedRequest).user?.id;
  const userId = typeof rawUserId === "string" ? rawUserId.trim() : "";
  if (!userId) {
    throw ApiError.unauthorized("Unauthorized access: user ID is missing");
  }
  return userId;
};

/**
 * Middleware to protect routes by verifying JWT tokens.
 * Extracts the user ID from the token and attaches it to the request object.
 */
export const authenticate = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const authHeader = req.headers.authorization;

  if (
    typeof authHeader !== "string" ||
    /[\u0000-\u0008\u000A-\u001F\u007F]/.test(authHeader) ||
    !/^bearer[ \t]/i.test(authHeader)
  ) {
    return next(ApiError.unauthorized("Authentication required: Missing or invalid authorization header format"));
  }

  const token = extractBearerToken(authHeader);
  if (!token) {
    return next(ApiError.unauthorized("Authentication required: Token is missing"));
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ["HS256"],
      clockTolerance: 5,
    });

    // A well-formed JWT always decodes to an object payload; string payloads
    // cannot carry the user id and must be rejected rather than coerced.
    if (typeof decoded === "string") {
      return next(ApiError.unauthorized("Authentication required: Token payload is malformed"));
    }

    const payload = decoded as { userId?: unknown; ver?: unknown; iat?: number; exp?: number };
    // A token minted with a different contract version must not be trusted
    // even if its signature verifies; legacy tokens without `ver` stay valid.
    if (payload.ver !== undefined && payload.ver !== AUTH_TOKEN_VERSION) {
      return next(ApiError.unauthorized("Authentication required: Unsupported token version"));
    }
    const userId = typeof payload.userId === "string" ? payload.userId.trim() : "";
    if (!userId) {
      return next(ApiError.unauthorized("Authentication required: Token payload is missing the user id"));
    }
    // Tokens must always carry an expiry claim; a signed token without one
    // would otherwise remain valid forever even if it leaked.
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
      return next(ApiError.unauthorized("Authentication required: Token has no expiry"));
    }

    // Check if token is nearing expiration (e.g. less than 1 hour left)
    if (isTokenExpiringSoon(payload.exp)) {
      res.setHeader("X-Token-Expiring-Soon", "true");
    }

    (req as AuthenticatedRequest).user = { id: userId };
    next();
  } catch (error) {
    return next(ApiError.unauthorized("Invalid or expired token. Please log in again."));
  }
};

/** Bumped when the bearer-token contract changes, echoed back to clients. */
export const AUTH_TOKEN_VERSION = 1;

/**
 * Attaches `req.user` when a valid bearer token is present and otherwise
 * continues anonymously. Lets list endpoints blend personal and public data
 * without a separate anonymous route; invalid credentials are never an error.
 */
export const optionalAuthenticate = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ["HS256"],
      clockTolerance: 5,
    });
    if (typeof decoded !== "string") {
      const payload = decoded as { userId?: unknown; ver?: unknown; exp?: number };
      const versionOk = payload.ver === undefined || payload.ver === AUTH_TOKEN_VERSION;
      const userId = typeof payload.userId === "string" ? payload.userId.trim() : "";
      const hasExpiry = typeof payload.exp === "number" && Number.isFinite(payload.exp);
      if (versionOk && userId && hasExpiry) {
        (req as AuthenticatedRequest).user = { id: userId };
        // Mirror `authenticate`: near-expiry tokens get a warning header so
        // clients on blended public/private endpoints can refresh in time.
        if (
          isTokenExpiringSoon(payload.exp) &&
          res &&
          typeof res.setHeader === "function"
        ) {
          res.setHeader("X-Token-Expiring-Soon", "true");
        }
      }
    }
  } catch {
    // An invalid or expired credential simply means "anonymous" here.
  }
  next();
};

/**
 * Reads the bearer token from an Authorization header, returning null when the
 * header uses another scheme or carries a blank credential. Centralizes the
 * parsing already used by `authenticate` so other callers (e.g. WebSocket
 * upgrades) accept exactly the same header shape.
 */
export const extractBearerToken = (header: string | undefined): string | null => {
  // Only spaces and tabs may separate the scheme from the credential; CR/LF
  // and other control characters could smuggle a second header line or
  // malformed credential past upstream parsers.
  if (
    typeof header !== "string" ||
    /[\u0000-\u0008\u000A-\u001F\u007F]/.test(header) ||
    !/^bearer[ \t]/i.test(header)
  ) {
    return null;
  }
  const token = header.replace(/^bearer[ \t]+/i, "").trim();
  if (!token || token.length > MAX_BEARER_TOKEN_LENGTH) return null;
  // Embedded whitespace means the header carried extra segments; a JWT never
  // contains spaces, so reject rather than passing a malformed credential on.
  if (/\s/.test(token)) return null;
  return token;
};

/**
 * Generates a new JWT for an authenticated user.
 * 
 * @param userId - The unique identifier of the user
 * @returns A signed JWT string
 */
export const generateToken = (userId: string): string => {
  const cleanUserId = typeof userId === "string" ? userId.trim() : "";
  if (!cleanUserId) {
    // Signing a token for a blank id would produce an unusable, confusing
    // credential; fail at the source rather than at verify time.
    throw ApiError.internal("Cannot issue an authentication token without a user id");
  }
  try {
    return jwt.sign({ userId: cleanUserId, ver: AUTH_TOKEN_VERSION }, config.jwtSecret, {
      expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"],
    });
  } catch {
    // A malformed JWT_EXPIRES_IN is a server configuration error; surface it
    // as a deliberate 500 API error rather than a raw jsonwebtoken exception.
    throw ApiError.internal("Failed to issue authentication token");
  }
};

/**
 * Utility to decode and inspect a token without throwing errors.
 * Useful for debugging or logging token metadata before actual validation.
 */
export const inspectToken = (
  token: string
): { decoded: string | jwt.JwtPayload | null; isValid: boolean; expired: boolean } => {
  // Reject structurally impossible credentials before handing them to the
  // verifier: JWTs never contain whitespace/control bytes and are bounded.
  if (
    typeof token !== "string" ||
    token.length > MAX_BEARER_TOKEN_LENGTH ||
    /[\u0000-\u0020\u007f]/.test(token)
  ) {
    return { decoded: null, isValid: false, expired: false };
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ["HS256"],
      clockTolerance: 5,
    });
    return { decoded, isValid: true, expired: false };
  } catch (error) {
    return {
      decoded: jwt.decode(token),
      isValid: false,
      expired: error instanceof jwt.TokenExpiredError,
    };
  }
};

/**
 * True when `userId` appears in the administrator allowlist. Ids are compared
 * after trimming so a stray space in `ADMIN_USER_IDS` cannot silently grant
 * or revoke access.
 */
export const isAdminUser = (
  userId: string,
  allowlist: readonly string[] = config.adminUserIds
): boolean => {
  if (typeof userId !== "string") return false;
  const cleanUserId = userId.trim();
  if (!cleanUserId) return false;
  return allowlist.some(
    (entry) => typeof entry === "string" && entry.trim() === cleanUserId
  );
};

/**
 * Returns the remaining lifetime of a JWT in seconds, or null when the claim
 * is missing or already expired. Lets handlers apply a shorter cache TTL than
 * the session itself so responses never outlive the token that authorized them.
 */
export const tokenSecondsRemaining = (exp: number | undefined): number | null => {
  if (typeof exp !== "number" || !Number.isFinite(exp)) return null;
  const remaining = Math.floor(exp - Date.now() / 1000);
  return remaining > 0 ? remaining : null;
};

/**
 * Restricts a route to configured administrators. Must be mounted after
 * `authenticate` so `req.user` is populated; an empty allowlist denies every
 * caller, which is the safe default for a fresh deployment.
 */
export const requireAdmin = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  const rawUserId = (req as AuthenticatedRequest).user?.id;
  const userId = typeof rawUserId === "string" ? rawUserId.trim() : "";
  if (!userId) {
    return next(ApiError.unauthorized("Authentication required."));
  }
  if (!isAdminUser(userId)) {
    return next(ApiError.forbidden("Administrator privileges are required."));
  }
  next();
};

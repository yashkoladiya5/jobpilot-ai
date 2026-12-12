import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { ApiError } from "../utils/ApiError";

export interface AuthenticatedRequest extends Request {
  user: { id: string };
}

/**
 * Returns the authenticated user's id from an Express request.
 * Throws a 401 ApiError when the request has no authenticated user, so
 * handlers can assume a valid id instead of re-checking for null/undefined.
 * Callers should only use this within routes protected by `authenticate`.
 */
export const getUserId = (req: Request): string => {
  const userId = (req as AuthenticatedRequest).user?.id?.trim();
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

  if (!authHeader || !/^bearer\s/i.test(authHeader)) {
    return next(ApiError.unauthorized("Authentication required: Missing or invalid authorization header format"));
  }

  const token = authHeader.replace(/^bearer\s+/i, "").trim();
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

    const payload = decoded as { userId?: unknown; iat?: number; exp?: number };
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
    const currentTimestamp = Math.floor(Date.now() / 1000);
    if (
      typeof payload.exp === "number" &&
      Number.isFinite(payload.exp) &&
      payload.exp - currentTimestamp < 3600
    ) {
      res.setHeader("X-Token-Expiring-Soon", "true");
    }

    (req as AuthenticatedRequest).user = { id: userId };
    next();
  } catch (error) {
    return next(ApiError.unauthorized("Invalid or expired token. Please log in again."));
  }
};

/**
 * Generates a new JWT for an authenticated user.
 * 
 * @param userId - The unique identifier of the user
 * @returns A signed JWT string
 */
export const generateToken = (userId: string): string => {
  return jwt.sign({ userId }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
};

/**
 * Utility to decode and inspect a token without throwing errors.
 * Useful for debugging or logging token metadata before actual validation.
 */
export const inspectToken = (
  token: string
): { decoded: string | jwt.JwtPayload | null; isValid: boolean; expired: boolean } => {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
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
  const cleanUserId = userId?.trim();
  return Boolean(cleanUserId) && allowlist.includes(cleanUserId);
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
  const userId = (req as AuthenticatedRequest).user?.id?.trim();
  if (!userId) {
    return next(ApiError.unauthorized("Authentication required."));
  }
  if (!isAdminUser(userId)) {
    return next(ApiError.forbidden("Administrator privileges are required."));
  }
  next();
};

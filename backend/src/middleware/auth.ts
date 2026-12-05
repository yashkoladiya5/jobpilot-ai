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
    }) as { userId?: unknown; iat: number; exp: number };

    const userId = typeof decoded.userId === "string" ? decoded.userId.trim() : "";
    if (!userId) {
      return next(ApiError.unauthorized("Authentication required: Token payload is missing the user id"));
    }

    // Check if token is nearing expiration (e.g. less than 1 hour left)
    const currentTimestamp = Math.floor(Date.now() / 1000);
    if (decoded.exp && (decoded.exp - currentTimestamp < 3600)) {
      res.setHeader('X-Token-Expiring-Soon', 'true');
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

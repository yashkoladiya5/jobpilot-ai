/**
 * Custom error class for API-related exceptions.
 * Extends the built-in Error class to include HTTP status codes.
 */
export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  constructor(statusCode: number, message: string, isOperational = true) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, ApiError.prototype);
  }

  static badRequest(message: string): ApiError {
    return new ApiError(400, message);
  }

  static unauthorized(message: string): ApiError {
    return new ApiError(401, message);
  }

  static notFound(message: string): ApiError {
    return new ApiError(404, message);
  }

  static forbidden(message: string): ApiError {
    return new ApiError(403, message);
  }

  static unprocessableEntity(message: string): ApiError {
    return new ApiError(422, message);
  }

  static conflict(message: string): ApiError {
    return new ApiError(409, message);
  }

  static tooManyRequests(message: string): ApiError {
    return new ApiError(429, message);
  }

  static payloadTooLarge(message: string): ApiError {
    return new ApiError(413, message);
  }

  static internal(message: string): ApiError {
    return new ApiError(500, message);
  }

  static badGateway(message: string = "Bad Gateway"): ApiError {
    return new ApiError(502, message);
  }
  
  static serviceUnavailable(message: string = "Service Unavailable"): ApiError {
    return new ApiError(503, message);
  }

  /** True for client errors (4xx) that callers can reasonably recover from. */
  get isClientError(): boolean {
    return this.statusCode >= 400 && this.statusCode < 500;
  }

  static timeout(message: string = "Request timed out"): ApiError {
    return new ApiError(408, message);
  }

  static gatewayTimeout(message: string = "Upstream gateway timed out"): ApiError {
    return new ApiError(504, message);
  }

  /** True when retrying the same request could reasonably succeed. */
  get isRetryable(): boolean {
    return this.statusCode === 408 || this.statusCode === 429 || this.isServerError;
  }

  /** True for 400/422 errors that carry per-field validation problems. */
  get isValidationError(): boolean {
    return this.statusCode === 400 || this.statusCode === 422;
  }

  /**
   * Suggested `Retry-After` in seconds for transient failures, or null when
   * retrying makes no sense. Rate limits get a conservative back-off so clients
   * never hammer the endpoint after being rejected.
   */
  get retryAfterSeconds(): number | null {
    if (this.statusCode === 429) return 30;
    if (this.statusCode === 408 || this.statusCode === 504) return 5;
    if (this.statusCode === 502 || this.statusCode === 503) return 10;
    return null;
  }

  /** JSON-safe shape used when serializing errors for logs or responses. */
  toJSON(): { name: string; statusCode: number; message: string } {
    return { name: this.name, statusCode: this.statusCode, message: this.message };
  }

  /** True for server faults (5xx) that usually need operator attention. */
  get isServerError(): boolean {
    return this.statusCode >= 500 && this.statusCode < 600;
  }
}

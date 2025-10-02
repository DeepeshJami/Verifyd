/**
 * Custom error classes for better error handling and status mapping
 */

export class ConsentMissingError extends Error {
  constructor(message: string = 'No active consent found for this identity') {
    super(message);
    this.name = 'ConsentMissingError';
  }
}

export class ConsentRevokedError extends Error {
  constructor(message: string = 'Consent has been revoked for this identity') {
    super(message);
    this.name = 'ConsentRevokedError';
  }
}

export class IdentityNotFoundError extends Error {
  constructor(message: string = 'Identity not found') {
    super(message);
    this.name = 'IdentityNotFoundError';
  }
}

export class RateLimitExceededError extends Error {
  constructor(message: string = 'Rate limit exceeded') {
    super(message);
    this.name = 'RateLimitExceededError';
  }
}

export class AuthenticationError extends Error {
  constructor(message: string = 'Authentication required') {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends Error {
  constructor(message: string = 'Insufficient permissions') {
    super(message);
    this.name = 'AuthorizationError';
  }
}

/**
 * Maps custom errors to HTTP status codes
 */
export function getStatusCodeForError(error: Error): number {
  switch (error.constructor) {
    case ConsentMissingError:
    case ConsentRevokedError:
    case AuthorizationError:
      return 403;
    case IdentityNotFoundError:
      return 404;
    case AuthenticationError:
      return 401;
    case RateLimitExceededError:
      return 429;
    default:
      return 500;
  }
}

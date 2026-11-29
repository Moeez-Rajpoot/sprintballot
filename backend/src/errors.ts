// One error type for every expected failure (wrong input, not logged in, not allowed...).
// The error handler (middleware/errorHandler.ts) turns it into a JSON reply.
export class HttpError extends Error {
  status: number; // HTTP status code, for example 404
  code: string; // short machine-readable name, for example "NOT_FOUND"

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Small helpers so the rest of the code can write: throw notFound();

export function badRequest(code: string, message: string) {
  return new HttpError(400, code, message);
}

export function unauthorized(message = 'Please log in.') {
  return new HttpError(401, 'UNAUTHORIZED', message);
}

export function forbidden(message = 'You are not allowed to do that.') {
  return new HttpError(403, 'FORBIDDEN', message);
}

export function notFound(message = 'Not found.') {
  return new HttpError(404, 'NOT_FOUND', message);
}

export function conflict(code: string, message: string) {
  return new HttpError(409, code, message);
}

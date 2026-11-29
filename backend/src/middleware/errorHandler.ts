import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../errors';

// Used when no route matched the URL.
export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
}

// Reads the "type" label that the express body parser puts on its own errors.
function bodyParserErrorType(err: unknown): string | null {
  if (typeof err === 'object' && err !== null) {
    const type = (err as { type?: unknown }).type;
    if (typeof type === 'string') {
      return type;
    }
  }
  return null;
}

// Every error leaves the API in the same shape: { error: { code, message } }.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  // An error we threw on purpose (wrong input, not allowed, not found...).
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }

  const type = bodyParserErrorType(err);

  // The request body was not valid JSON.
  if (type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' } });
    return;
  }

  // The request body was bigger than the limit.
  if (type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'The request body is too large.' } });
    return;
  }

  // Anything else is a bug. Log the message only (never the request body, it may hold a password).
  let message = 'unknown';
  if (err instanceof Error) {
    message = err.message;
  }
  console.error('Unexpected error:', message);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.' } });
}

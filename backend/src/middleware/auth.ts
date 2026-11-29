// Reads the header "Authorization: Bearer <login token>" and puts the user id on the request.
import type { NextFunction, Request, Response } from 'express';
import { unauthorized } from '../errors';
import { readLoginToken } from '../lib/tokens';
import { findUserById } from '../repos/users';

// Tell TypeScript that after this middleware has run, `req.userId` exists.
declare module 'express-serve-static-core' {
  interface Request {
    userId: string;
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  // 1. Find the token in the header.
  const header = req.header('authorization') ?? '';
  const match = /^Bearer (.+)$/i.exec(header);
  if (!match) {
    throw unauthorized();
  }

  // 2. The token must be valid and not expired.
  const userId = readLoginToken(match[1].trim());
  if (!userId) {
    throw unauthorized();
  }

  // 3. The account must still exist, not only the token be valid.
  const user = await findUserById(userId);
  if (!user) {
    throw unauthorized();
  }

  req.userId = userId;
  next();
}

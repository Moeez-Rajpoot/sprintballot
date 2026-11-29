// Passwords are never stored as text. We store a bcrypt hash and compare against it.
import bcrypt from 'bcrypt';
import { bcryptCost } from '../config';

// Turns a password into a hash that is safe to store.
export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, bcryptCost());
}

// True when `plain` is the password that produced `hash`.
export function checkPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

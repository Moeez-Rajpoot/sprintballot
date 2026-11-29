// Input checks with the zod library. A failed check becomes a clean 400 error.
import { z } from 'zod';
import { HttpError, notFound } from '../errors';

// Checks `data` against `schema`. Returns the cleaned data, or throws a 400 error
// that names the first thing that is wrong, for example "email: must be a valid email address".
export function parse<S extends z.ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data;
  }

  const firstProblem = result.error.issues[0];
  let fieldName = '';
  if (firstProblem.path.length > 0) {
    fieldName = firstProblem.path.join('.') + ': ';
  }
  throw new HttpError(400, 'VALIDATION_ERROR', fieldName + firstProblem.message);
}

export const uuidSchema = z.string().uuid();

// Reads an id from the URL. An id that is not a valid UUID can never match a row,
// so it is reported as "not found" (404).
export function idParam(value: unknown): string {
  const result = uuidSchema.safeParse(value);
  if (!result.success) {
    throw notFound();
  }
  return result.data;
}

// Text without spaces at the start and end, not empty, with a maximum length.
export function text(maxLength: number) {
  return z
    .string()
    .trim()
    .min(1, 'must not be empty')
    .max(maxLength, `must be at most ${maxLength} characters`);
}

// An email address, in lower case.
export const email = z.string().trim().toLowerCase().email('must be a valid email address').max(254);

// A password of 8 to 200 characters.
export const password = z.string().min(8, 'must be at least 8 characters').max(200);

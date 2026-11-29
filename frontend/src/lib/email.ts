// Checks that a text looks like a real email address.
// The browser's own email box accepts "abc@gmail" (no ending like .com), so we check a bit more:
// something before the @, then a domain with at least one dot and an ending of 2 or more letters.
export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/.test(value.trim());
}

// The sentence shown when the email is not valid.
export const INVALID_EMAIL_MESSAGE = 'Please enter a valid email address, for example name@example.com.';

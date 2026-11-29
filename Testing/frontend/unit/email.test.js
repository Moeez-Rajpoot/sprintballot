// Unit tests for lib/email.ts
// isValidEmail decides if a text looks like a real email address. It was added to fix a bug:
// the sign-up page used to accept "abc@gmail" (no ending like .com).

import { isValidEmail } from '@/lib/email';

describe('isValidEmail', () => {
  it('accepts normal emails', () => {
    expect(isValidEmail('abc@gmail.com')).toBe(true);
    expect(isValidEmail('first.last+tag@mail.example.co.uk')).toBe(true);
  });

  it('refuses the mistakes a person might type, including the old bug "abc@gmail"', () => {
    const badEmails = ['', 'abc', 'abc@', '@gmail.com', 'abc@gmail', 'abc@gmail.', 'abc @gmail.com', 'a@b@gmail.com'];

    for (const badEmail of badEmails) {
      expect(isValidEmail(badEmail), `"${badEmail}" should be refused`).toBe(false);
    }
  });
});

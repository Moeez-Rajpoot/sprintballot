-- Email confirmation at sign up. A new public sign up starts with email_verified = false and gets a 6-digit code by email;
-- the account can log in only after the code is entered. Existing accounts and people who joined by invitation (the
-- invitation link already proves they own the address) stay verified, so the default is true.
ALTER TABLE users ADD COLUMN email_verified boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN verification_code_hash text;
ALTER TABLE users ADD COLUMN verification_expires_at timestamptz;
ALTER TABLE users ADD COLUMN verification_sent_at timestamptz;
ALTER TABLE users ADD COLUMN verification_attempts integer NOT NULL DEFAULT 0;

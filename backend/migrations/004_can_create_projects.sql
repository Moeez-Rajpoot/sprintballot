-- Only managers create projects. A person who joined through an invitation is a team member: they cannot start a
-- project of their own (and so cannot become a Project Manager and invite people). Public signup still makes a manager.
ALTER TABLE users ADD COLUMN can_create_projects boolean NOT NULL DEFAULT true;
UPDATE users SET can_create_projects = false
WHERE lower(email) IN (SELECT lower(email) FROM invitations WHERE used_at IS NOT NULL);

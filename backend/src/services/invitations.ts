// Inviting team members. The secret token is shown once; only its hash is stored.
import { z } from 'zod';
import { frontendUrl, isProduction } from '../config';
import { Db, withTransaction } from '../db';
import { conflict, HttpError, notFound } from '../errors';
import { emailIsConfigured, sendInvitationEmail } from '../lib/mailer';
import { checkPassword, hashPassword } from '../lib/passwords';
import { hashToken, isTokenShape, newInviteToken, signLoginToken } from '../lib/tokens';
import { email, parse, password, text } from '../lib/validate';
import * as invitations from '../repos/invitations';
import * as projects from '../repos/projects';
import * as users from '../repos/users';
import { publicUser } from './auth';
import { isUniqueViolation, requireManager } from './access';

// An invitation link works for 72 hours.
const INVITE_HOURS = 72;

const inviteSchema = z.object({ name: text(100), email });
const acceptSchema = z.object({ password });

// The Project Manager invites somebody by name and email.
// If email is set up, the invitation is emailed to the person. If not, the invitation link is returned
// and the Project Manager sends it to the person.
export async function inviteMember(userId: string, projectId: string, body: unknown) {
  await requireManager(userId, projectId);
  const data = parse(inviteSchema, body);

  // The person must not be a member of this project already.
  const members = await projects.listMembers(projectId);
  for (const member of members) {
    if (member.email.toLowerCase() === data.email) {
      throw conflict('ALREADY_MEMBER', 'That person is already a member of this project.');
    }
  }

  // Somebody who already has an account (from another project) does not get a second one.
  // They join with the password they already have.
  const accountOfInvitedPerson = await users.findUserByEmail(data.email);
  const existingAccount = accountOfInvitedPerson !== null;

  // Make the secret token and save the invitation (only the hash of the token is saved).
  const token = newInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_HOURS * 60 * 60 * 1000);
  const created = await invitations.createInvitation({
    projectId: projectId,
    name: data.name,
    email: data.email,
    tokenHash: hashToken(token),
    invitedBy: userId,
    expiresAt: expiresAt,
  });

  const inviteUrl = `${frontendUrl()}/accept-invite?token=${token}`;

  const project = await projects.getProjectWithCount(projectId);
  let projectName = 'a SprintBallot project';
  if (project) {
    projectName = project.name;
  }

  // When email is set up (SMTP settings), the invitation is sent to the person's real email.
  // Then the link is NOT sent back to the page: only the person's inbox has it.
  if (emailIsConfigured()) {
    const inviter = await users.findUserById(userId);
    let invitedBy = 'The Project Manager';
    if (inviter) {
      invitedBy = inviter.name;
    }

    try {
      await sendInvitationEmail({
        to: data.email,
        name: data.name,
        projectName: projectName,
        invitedBy: invitedBy,
        inviteUrl: inviteUrl,
        existingAccount: existingAccount,
        validHours: INVITE_HOURS,
      });
      console.log(`[mail] Invitation email sent to ${data.email}`);
      return {
        id: created.id,
        email: data.email,
        expiresAt: created.expiresAt.toISOString(),
        existingAccount: existingAccount,
        emailSent: true,
      };
    } catch (err) {
      // The invitation is saved, but the email could not be sent (wrong SMTP password, no internet...).
      // The Project Manager gets the link instead, so the invitation is not lost.
      // The log line has the reason only: never the link or the SMTP password.
      const reason = err instanceof Error ? err.message : 'unknown error';
      console.error(`[mail] Could not send the invitation email to ${data.email}: ${reason}`);
      return {
        id: created.id,
        email: data.email,
        expiresAt: created.expiresAt.toISOString(),
        existingAccount: existingAccount,
        emailSent: false,
        emailError: 'The email could not be sent. Send the link below to the person yourself.',
        inviteUrl: inviteUrl,
      };
    }
  }

  // Email is not set up. In development the message goes to the dev_mailbox table instead.
  // The log line names the recipient only: it never contains the link.
  if (!isProduction()) {
    let whatToDo = 'Open this link to set your password';
    if (existingAccount) {
      whatToDo = 'Open this link and enter the password of your existing SprintBallot account to join';
    }

    await invitations.writeMailbox({
      to: data.email,
      subject: `You are invited to ${projectName}`,
      body:
        `Hello ${data.name},\n\n` +
        `You have been invited to join "${projectName}" on SprintBallot.\n` +
        `${whatToDo} (valid for ${INVITE_HOURS} hours, one use only):\n` +
        `${inviteUrl}\n`,
    });
    console.log(`[mail] Invitation for ${data.email} written to the dev mailbox (GET /api/dev/mailbox)`);
  }

  return {
    id: created.id,
    email: data.email,
    expiresAt: created.expiresAt.toISOString(),
    inviteUrl: inviteUrl,
    existingAccount: existingAccount,
    emailSent: false,
  };
}

// The invitations of the project that have been sent but not accepted yet. Only the Project Manager sees them.
// The secret link is not part of the list: it is shown once when the invitation is created (only its hash is stored).
// `expired` is true when the 72 hours have passed. The person can no longer use that link, so the manager
// has to send a new invitation (which replaces the old one).
export async function listPendingInvitations(userId: string, projectId: string) {
  await requireManager(userId, projectId);

  const rows = await invitations.listPendingForProject(projectId);

  return rows.map((row) => {
    const hasExpired = row.expires_at.getTime() <= Date.now();
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      sentAt: row.created_at.toISOString(),
      expiresAt: row.expires_at.toISOString(),
      expired: hasExpired,
    };
  });
}

// The Project Manager cancels an invitation that has not been accepted. The invitation is deleted,
// so its link no longer works (the person who opens it sees "This invitation link is not valid.").
// An invitation that was already accepted cannot be cancelled here: the person is a member now.
export async function cancelInvitation(userId: string, projectId: string, invitationId: string) {
  await requireManager(userId, projectId);

  const wasDeleted = await invitations.deletePending(projectId, invitationId);
  if (!wasDeleted) {
    throw notFound('That invitation was not found. It may already have been accepted or cancelled.');
  }
}

// Looks up an invitation by its token and checks that it can still be used.
//   unknown token         -> 404
//   already used / expired -> 410
async function findUsableInvitation(token: string, db?: Db, lockRow = false) {
  if (!isTokenShape(token)) {
    throw notFound('This invitation link is not valid.');
  }

  const invitation = await invitations.findByTokenHash(hashToken(token), db, lockRow);
  if (!invitation) {
    throw notFound('This invitation link is not valid.');
  }

  if (invitation.used_at) {
    throw new HttpError(410, 'INVITATION_USED', 'This invitation has already been used or replaced.');
  }

  const hasExpired = invitation.expires_at.getTime() <= Date.now();
  if (hasExpired) {
    throw new HttpError(410, 'INVITATION_EXPIRED', 'This invitation has expired. Ask the Project Manager for a new one.');
  }

  return invitation;
}

// What the invitation page shows before the person accepts. Nothing else is revealed.
export async function viewInvitation(token: string) {
  const invitation = await findUsableInvitation(token);

  // existingAccount: the page then asks for the existing password instead of a new one.
  const accountOfInvitedPerson = await users.findUserByEmail(invitation.email);
  const existingAccount = accountOfInvitedPerson !== null;

  return {
    valid: true,
    name: invitation.name,
    email: invitation.email,
    projectName: invitation.project_name,
    expiresAt: invitation.expires_at.toISOString(),
    existingAccount: existingAccount,
  };
}

// The invited person accepts the invitation.
//  - New person: an account is created with the password they choose.
//  - Person who already has an account: they type their existing password and are added to the project.
export async function acceptInvitation(token: string, body: unknown) {
  const data = parse(acceptSchema, body);
  const passwordHash = await hashPassword(data.password);

  try {
    return await withTransaction(async (db) => {
      // The invitation row is locked, so two people cannot use the same link at the same moment.
      const invitation = await findUsableInvitation(token, db, true);

      const existingUser = await users.findUserByEmail(invitation.email, db);

      if (existingUser) {
        // The person already has an account, so no new password is made. The password they typed
        // must be the one they have, so a stolen link alone cannot put somebody else's account into a project.
        const passwordIsCorrect = await checkPassword(data.password, existingUser.password_hash);
        if (!passwordIsCorrect) {
          throw new HttpError(401, 'INVALID_CREDENTIALS', 'That is not the password of your existing SprintBallot account.');
        }

        const roleInProject = await projects.getRole(invitation.project_id, existingUser.id);
        if (roleInProject) {
          throw conflict('ALREADY_MEMBER', 'You are already a member of this project.');
        }

        await projects.addMember(invitation.project_id, existingUser.id, 'TEAM_MEMBER', db);
        // The invitation went to this email address, so the person has shown they own it.
        await users.markEmailVerified(existingUser.id, db);
        await invitations.markUsed(invitation.id, db);
        return { token: signLoginToken(existingUser.id), user: publicUser(existingUser) };
      }

      // A new person: create the account (a team member, who cannot create projects) and add it to the project.
      const newUser = await users.createUser(
        { name: invitation.name, email: invitation.email, passwordHash: passwordHash, canCreateProjects: false },
        db,
      );
      await projects.addMember(invitation.project_id, newUser.id, 'TEAM_MEMBER', db);
      await invitations.markUsed(invitation.id, db);
      return { token: signLoginToken(newUser.id), user: publicUser(newUser) };
    });
  } catch (err) {
    // Two accounts with the same email at the same moment: the database refuses the second one.
    if (isUniqueViolation(err)) {
      throw conflict('EMAIL_TAKEN', 'An account with this email already exists. Please log in instead.');
    }
    throw err;
  }
}

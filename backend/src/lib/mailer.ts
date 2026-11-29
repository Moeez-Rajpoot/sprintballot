// Sends emails with SMTP (works with Gmail, Outlook, Brevo, SendGrid and any other mail provider).
// The settings come from environment variables (see config.ts mailSettings and .env.example).
import nodemailer from 'nodemailer';
import { mailSettings } from '../config';

// True when email is set up, so invitations can be sent by email.
export function emailIsConfigured(): boolean {
  return mailSettings() !== null;
}

// Makes text safe to put inside HTML (so a name like "<b>x</b>" cannot change the look of the email).
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface InvitationEmail {
  to: string; // the email address of the invited person
  name: string; // the name of the invited person
  projectName: string;
  invitedBy: string; // the name of the Project Manager
  inviteUrl: string; // the secret link (valid for `validHours` hours, one use)
  existingAccount: boolean; // true: the person already has an account and joins with their current password
  validHours: number;
}

// Sends the invitation email. Throws an error when the mail server refuses it
// (wrong password, wrong host, no internet...). The caller decides what to do then.
export async function sendInvitationEmail(email: InvitationEmail): Promise<void> {
  const settings = mailSettings();
  if (!settings) {
    throw new Error('Email is not set up.');
  }

  const transporter = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    auth: { user: settings.user, pass: settings.password },
    // Do not wait for ever when the mail server cannot be reached.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  // What the person has to do after opening the link.
  let whatToDo = 'Open the link, choose a password and join the project.';
  if (email.existingAccount) {
    whatToDo = 'Open the link and enter the password of your existing SprintBallot account to join the project.';
  }

  const subject = `You are invited to join "${email.projectName}" on SprintBallot`;

  // The plain text version (for mail programs that do not show HTML).
  const text =
    `Hello ${email.name},\n\n` +
    `${email.invitedBy} invited you to join the project "${email.projectName}" on SprintBallot.\n\n` +
    `${whatToDo}\n${email.inviteUrl}\n\n` +
    `The link works once and is valid for ${email.validHours} hours.\n` +
    `If you did not expect this invitation, you can ignore this email.\n`;

  // The HTML version, with a button.
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#172B4D;line-height:1.5">` +
    `<h2 style="margin:0 0 12px">You are invited to SprintBallot</h2>` +
    `<p>Hello ${escapeHtml(email.name)},</p>` +
    `<p><strong>${escapeHtml(email.invitedBy)}</strong> invited you to join the project ` +
    `<strong>${escapeHtml(email.projectName)}</strong>.</p>` +
    `<p>${escapeHtml(whatToDo)}</p>` +
    `<p style="margin:24px 0"><a href="${escapeHtml(email.inviteUrl)}" ` +
    `style="background:#2563EB;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">` +
    `Join the project</a></p>` +
    `<p style="font-size:13px;color:#64748B">If the button does not work, copy this link into your browser:<br>` +
    `${escapeHtml(email.inviteUrl)}</p>` +
    `<p style="font-size:13px;color:#64748B">The link works once and is valid for ${email.validHours} hours. ` +
    `If you did not expect this invitation, you can ignore this email.</p>` +
    `</div>`;

  await transporter.sendMail({ from: settings.from, to: email.to, subject: subject, text: text, html: html });
}

import "server-only";
import nodemailer from "nodemailer";

const DEFAULT_FROM = "EPRFlow <no-reply@eprflow.local>";

/**
 * SMTP settings from the environment, or null when email is not set up.
 * Values are trimmed: a host pasted with a trailing space fails the DNS lookup with an error
 * that never mentions the space. The password is used exactly as given, since it may be real.
 */
export function smtpSettings(env: Record<string, string | undefined> = process.env) {
  const host = env.SMTP_HOST?.trim();
  if (!host) return null;
  const port = Number(env.SMTP_PORT?.trim() || 587);
  const user = env.SMTP_USER?.trim();
  return {
    transport: { host, port, secure: port === 465, auth: user ? { user, pass: env.SMTP_PASSWORD } : undefined },
    from: env.EMAIL_FROM?.trim() || DEFAULT_FROM,
  };
}

/** Whether outgoing email is set up; without it, emails are only logged to the console. */
export function isEmailConfigured() {
  return smtpSettings() !== null;
}

let transporter: nodemailer.Transporter | null = null;

/** Sends an email; returns false (and logs) instead of throwing so callers can degrade gracefully. */
export async function sendEmail(message: { to: string; subject: string; text: string; html?: string }) {
  const settings = smtpSettings();
  if (!settings) {
    console.info(`[email] SMTP not configured — would send "${message.subject}" to ${message.to}`);
    return false;
  }
  try {
    transporter ??= nodemailer.createTransport(settings.transport);
    await transporter.sendMail({ from: settings.from, ...message });
    return true;
  } catch (error) {
    console.error("[email] send failed", error);
    return false;
  }
}

export function appUrl(path: string) {
  return new URL(path, process.env.APP_URL ?? "http://localhost:3000").toString();
}

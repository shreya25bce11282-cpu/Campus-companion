import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";
import { escapeHtml } from "../lib/sanitize.js";

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      ...(env.SMTP_USER
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
        : {})
    });
  }
  return transporter;
}

function wrapLayout(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#F6F8F7;font-family:Inter,Arial,sans-serif;color:#1F2933;line-height:1.6;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E1E8E5;border-radius:16px;padding:28px;">
      <p style="margin:0 0 8px;color:#2A7F8E;font-weight:600;font-size:14px;">${escapeHtml(env.APP_NAME)}</p>
      <h1 style="margin:0 0 16px;font-size:20px;color:#1F2933;">${escapeHtml(title)}</h1>
      ${bodyHtml}
      <hr style="border:none;border-top:1px solid #E1E8E5;margin:24px 0 16px;" />
      <p style="margin:0;font-size:12px;color:#52606D;">
        In immediate distress in India? Call Tele-MANAS at <strong>${escapeHtml(env.NATIONAL_MENTAL_HEALTH_HELPLINE_NUMBER)}</strong> or Emergency Services at <strong>${escapeHtml(env.NATIONAL_EMERGENCY_NUMBER)}</strong>.
      </p>
    </div>
  </body>
</html>`;
}

async function sendMail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  devLinkHint?: string;
}): Promise<boolean> {
  const client = getTransporter();
  if (!client) {
    if (env.NODE_ENV === "development") {
      logger.info(
        { to: params.to, subject: params.subject, devLinkHint: params.devLinkHint },
        "SMTP_HOST not set; email skipped in local development"
      );
    }
    return false;
  }

  try {
    await client.sendMail({
      from: env.EMAIL_FROM,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text
    });
    return true;
  } catch (err) {
    logger.warn(
      { subject: params.subject, err: err instanceof Error ? err.message : String(err) },
      "Email delivery failed"
    );
    return false;
  }
}

export async function sendVerificationEmail(to: string, token: string): Promise<boolean> {
  const url = `${env.WEB_ORIGIN.split(",")[0]?.trim()}/verify-email?token=${encodeURIComponent(token)}`;
  return sendMail({
    to,
    subject: `Verify your ${env.APP_NAME} account`,
    html: wrapLayout(
      "Welcome, glad you are here",
      `<p>Confirm your college email address to activate your calm space on ${escapeHtml(env.APP_NAME)}.</p>
       <p style="margin:20px 0;">
         <a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#2A7F8E;color:#FFFFFF;text-decoration:none;border-radius:12px;font-weight:600;">Verify my email</a>
       </p>
       <p style="font-size:13px;color:#52606D;">This link expires in 24 hours. If you did not sign up, you can safely ignore this email.</p>`
    ),
    text: `Welcome to ${env.APP_NAME}. Verify your email within 24 hours: ${url}`,
    devLinkHint: url
  });
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<boolean> {
  const url = `${env.WEB_ORIGIN.split(",")[0]?.trim()}/reset-password?token=${encodeURIComponent(token)}`;
  return sendMail({
    to,
    subject: `Reset your ${env.APP_NAME} password`,
    html: wrapLayout(
      "Password reset request",
      `<p>We received a request to reset your password. Use the button below to choose a new one.</p>
       <p style="margin:20px 0;">
         <a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#2A7F8E;color:#FFFFFF;text-decoration:none;border-radius:12px;font-weight:600;">Reset password</a>
       </p>
       <p style="font-size:13px;color:#52606D;">This single-use link expires in 30 minutes. If you did not request it, your password has not changed.</p>`
    ),
    text: `Reset your ${env.APP_NAME} password (valid 30 minutes): ${url}`,
    devLinkHint: url
  });
}

export async function sendAppointmentReminderEmail(params: {
  to: string;
  startAtIso: string;
  mode: string;
}): Promise<boolean> {
  const formatted = new Date(params.startAtIso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata"
  });
  return sendMail({
    to: params.to,
    subject: `Gentle reminder: your counseling check-in (${formatted})`,
    html: wrapLayout(
      "Upcoming counseling session",
      `<p>This is a gentle reminder for your ${escapeHtml(params.mode)} counseling check-in scheduled for <strong>${escapeHtml(formatted)} IST</strong>.</p>
       <p style="font-size:13px;color:#52606D;">You can reschedule or cancel anytime from the Counseling Hub.</p>`
    ),
    text: `Reminder: your ${params.mode} counseling session is scheduled for ${formatted} IST.`
  });
}

export async function sendTrustedContactAlertEmail(params: {
  to: string;
  contactName: string;
  studentLabel: string;
}): Promise<boolean> {
  return sendMail({
    to: params.to,
    subject: `Support check-in requested by ${params.studentLabel}`,
    html: wrapLayout(
      "Someone you care about asked for support",
      `<p>Hello ${escapeHtml(params.contactName)},</p>
       <p><strong>${escapeHtml(params.studentLabel)}</strong> tapped "Notify my trusted contact" inside ${escapeHtml(env.APP_NAME)} because they could use a kind check-in right now.</p>
       <p>Consider reaching out with a warm call or message. If you believe there is immediate danger, please call <strong>${escapeHtml(env.NATIONAL_EMERGENCY_NUMBER)}</strong> or Tele-MANAS at <strong>${escapeHtml(env.NATIONAL_MENTAL_HEALTH_HELPLINE_NUMBER)}</strong>.</p>
       <p style="font-size:13px;color:#52606D;">No private chat messages or journal notes are shared in this alert.</p>`
    ),
    text: `Hello ${params.contactName}, ${params.studentLabel} requested a check-in via ${env.APP_NAME}. Please reach out warmly, or call ${env.NATIONAL_EMERGENCY_NUMBER} if urgent.`
  });
}

export async function sendWeeklyWellnessEmail(params: {
  to: string;
  checkIns: number;
  averageMoodText: string;
  gentleNote: string;
}): Promise<boolean> {
  return sendMail({
    to: params.to,
    subject: `Your gentle weekly recap from ${env.APP_NAME}`,
    html: wrapLayout(
      "Your week, gently summarized",
      `<p>You checked in <strong>${params.checkIns}</strong> time(s) this past week.</p>
       <p>${escapeHtml(params.averageMoodText)}</p>
       <p>${escapeHtml(params.gentleNote)}</p>
       <p style="font-size:13px;color:#52606D;">You can pause weekly emails anytime in Settings.</p>`
    ),
    text: `Weekly recap: ${params.checkIns} check-in(s). ${params.averageMoodText} ${params.gentleNote}`
  });
}
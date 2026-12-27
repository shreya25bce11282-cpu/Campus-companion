import webpush from "web-push";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { logger } from "../lib/logger.js";

const pushConfigured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

if (pushConfigured) {
  webpush.setVapidDetails(
    env.VAPID_SUBJECT,
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY
  );
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

// Checks whether the current IST time falls inside a student's quiet-hours window
// (handles overnight ranges such as 22:30 to 07:00 properly).
export function isWithinQuietHours(
  start: string | null | undefined,
  end: string | null | undefined,
  now = new Date()
): boolean {
  if (!start || !end) return false;
  const istTime = now.toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const current = toMinutes(istTime);
  const startMin = toMinutes(start);
  const endMin = toMinutes(end);

  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return current >= startMin && current < endMin;
  }
  return current >= startMin || current < endMin;
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string }
): Promise<number> {
  if (!pushConfigured) return 0;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { quietHoursStart: true, quietHoursEnd: true, pushSubscriptions: true }
  });

  if (!user || user.pushSubscriptions.length === 0) return 0;
  if (isWithinQuietHours(user.quietHoursStart, user.quietHoursEnd)) {
    return 0;
  }

  let sent = 0;
  const serialized = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? "/"
  });

  for (const sub of user.pushSubscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth }
        },
        serialized
      );
      sent += 1;
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        // Subscription expired or revoked by browser; remove it cleanly
        await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
      } else {
        logger.warn(
          { err: err instanceof Error ? err.message : String(err) },
          "Web push send failed"
        );
      }
    }
  }

  return sent;
}
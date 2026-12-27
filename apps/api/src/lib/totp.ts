import { authenticator } from "otplib";
import QRCode from "qrcode";
import { env } from "../config/env.js";

// Allow a tiny 30-second clock drift window on either side for phones
authenticator.options = {
  window: 1,
  digits: 6,
  step: 30
};

export interface TotpEnrollment {
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
}

export async function generateTotpEnrollment(email: string): Promise<TotpEnrollment> {
  const secret = authenticator.generateSecret();
  const otpauthUrl = authenticator.keyuri(email, env.APP_NAME, secret);
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 1
  });
  return { secret, otpauthUrl, qrDataUrl };
}

export function verifyTotpToken(secret: string, token: string): boolean {
  try {
    return authenticator.verify({ token: token.trim(), secret });
  } catch {
    return false;
  }
}
import { z } from "zod";
import { LIMITS } from "../constants.js";

const normalizedEmail = z
  .string()
  .trim()
  .toLowerCase()
  .email("Please enter a valid college email address.")
  .max(254);

// Balanced password rule: strong length + mix of letter and number/symbol
const strongPassword = z
  .string()
  .min(LIMITS.PASSWORD_MIN, `Use at least ${LIMITS.PASSWORD_MIN} characters.`)
  .max(LIMITS.PASSWORD_MAX)
  .regex(/[A-Za-z]/, "Include at least one letter.")
  .regex(/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/, "Include at least one number or symbol.");

export const signupSchema = z.object({
  email: normalizedEmail,
  password: strongPassword,
  consentAccepted: z.literal(true, {
    errorMap: () => ({
      message: "Please read and accept the privacy notice before creating your account."
    })
  })
});

export const loginSchema = z.object({
  email: normalizedEmail,
  password: z.string().min(1, "Password is required.").max(LIMITS.PASSWORD_MAX),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app.")
    .optional()
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16, "Invalid verification link.").max(256)
});

export const resendVerificationSchema = z.object({
  email: normalizedEmail
});

export const forgotPasswordSchema = z.object({
  email: normalizedEmail
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, "Invalid reset link.").max(256),
  newPassword: strongPassword
});

export const totpCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit authenticator code.")
});

export const disableTotpSchema = z.object({
  password: z.string().min(1, "Current password is required.").max(LIMITS.PASSWORD_MAX),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit authenticator code.")
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type TotpCodeInput = z.infer<typeof totpCodeSchema>;
export type DisableTotpInput = z.infer<typeof disableTotpSchema>;
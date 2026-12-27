// Remove control characters (keeping newlines and tabs) and strip HTML tags
// while preserving Devanagari, Bengali, Tamil, Marathi, emoji, and normal punctuation.
export function sanitizePlainText(input: string): string {
  return input
    .replace(/\u0000/g, "")
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/on\w+\s*=/gi, "")
    .trim();
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Lightweight moderation screen for public community spaces (peer circles, wins, Q&A).
// Note: we deliberately avoid flagging normal distress expressions like "I hate exams"
// or "I feel terrible today". Crisis phrases are handled separately by crisis-detector.ts.
const BLOCKED_PATTERNS: RegExp[] = [
  /\b(fuck(ing|er|ed)?|motherfucker|shithead|asshole|bitch|bastard|slut|whore)\b/i,
  /\b(kill yourself|kys|go die|nobody likes you|worthless loser|retard)\b/i,
  /\b(chutiya|madarchod|behenchod|bhosdike|harami|randi|gandu)\b/i
];

export interface ModerationCheckResult {
  flagged: boolean;
  reason: string | null;
}

export function checkCommunityText(input: string): ModerationCheckResult {
  const cleaned = sanitizePlainText(input);
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(cleaned)) {
      return {
        flagged: true,
        reason: "Contains harassment or abusive language that does not fit our safe space guidelines."
      };
    }
  }
  return { flagged: false, reason: null };
}
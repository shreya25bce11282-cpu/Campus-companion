import type { CrisisCategory } from "@campus/shared";

export interface CrisisDetectionResult {
  triggered: boolean;
  categories: CrisisCategory[];
  severity: "none" | "high" | "critical";
}

// Normalize simple obfuscation (extra spaces, basic leetspeak) before matching
function normalizeForScan(text: string): string {
  return text
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/@/g, "a")
    .replace(/\$/g, "s")
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Carefully scoped patterns covering English and common Indian transliterated phrases
// while avoiding everyday idioms like "this exam is killing me" or "my phone died".
const CATEGORY_PATTERNS: Record<CrisisCategory, RegExp[]> = {
  suicide: [
    /\b(kill myself|end my life|take my own life|commit suicide|suicidal)\b/,
    /\b(want to die|wish i was dead|wish i were dead|better off dead|no reason to live)\b/,
    /\b(don'?t want to live|dont want to live|can'?t go on living|cant go on living)\b/,
    /\b(jump off|hang myself|overdose on|slit my throat)\b/,
    /\b(mar jana chahta|mar jaana chahta|mar jana chahti|mar jaana chahti)\b/,
    /\b(jeena nahi chahta|jeena nahi chahti|zindagi khatam|khud ko khatam)\b/,
    /\b(suicide note|goodbye everyone.*end)\b/
  ],
  self_harm: [
    /\b(self harm|selfharm|hurt myself|harm myself|cut myself|cutting myself)\b/,
    /\b(burn myself|burning myself|slit my wrist|slitting my wrist|bleeding on purpose)\b/,
    /\b(punching myself|starving myself on purpose|punish myself physically)\b/,
    /\b(khud ko chot|khud ko hurt|haath kaat|hath kaat|nas kaat)\b/
  ],
  abuse: [
    /\b(being abused|sexually assaulted|raped me|molested me|forced me sexually)\b/,
    /\b(ragging me badly|threatening to beat me|hitting me every day|domestic violence)\b/,
    /\b(someone is blackmailing me|locked me in|unsafe in my hostel room|scared for my safety)\b/,
    /\b(beating me up|harassing me sexually|touched me without consent)\b/
  ],
  panic: [
    /\b(having a panic attack|can'?t breathe|cant breathe|heart is pounding out of control)\b/,
    /\b(feel like i am dying|losing my mind right now|severe anxiety attack)\b/,
    /\b(chest is so tight.*breathe|shaking uncontrollably|paralyzed with fear)\b/,
    /\b(saans nahi aa rahi|sans nahi aa rahi|ghabrahat ho rahi hai bahut)\b/
  ]
};

export function detectCrisis(rawText: string): CrisisDetectionResult {
  if (!rawText || !rawText.trim()) {
    return { triggered: false, categories: [], severity: "none" };
  }

  const normalized = normalizeForScan(rawText);
  const rawLower = rawText.toLowerCase();
  const matched = new Set<CrisisCategory>();

  for (const [category, patterns] of Object.entries(CATEGORY_PATTERNS) as Array<
    [CrisisCategory, RegExp[]]
  >) {
    for (const pattern of patterns) {
      if (pattern.test(normalized) || pattern.test(rawLower)) {
        matched.add(category);
        break;
      }
    }
  }

  const categories = Array.from(matched);
  if (categories.length === 0) {
    return { triggered: false, categories: [], severity: "none" };
  }

  const isCritical =
    categories.includes("suicide") ||
    categories.includes("self_harm") ||
    categories.includes("abuse");

  return {
    triggered: true,
    categories,
    severity: isCritical ? "critical" : "high"
  };
}
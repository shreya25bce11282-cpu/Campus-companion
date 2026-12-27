import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tokensPath = path.resolve(__dirname, "../apps/web/src/styles/tokens.css");

// Remove CSS /* ... */ comments before parsing variable declarations
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

// Extract --var: #HEX pairs from blocks matching includeSnippet and excluding excludeSnippet
function parseBlock(css, includeSnippet, excludeSnippet = null) {
  const vars = {};
  const blocks = css.split("}");
  for (const rawBlock of blocks) {
    const openIdx = rawBlock.indexOf("{");
    if (openIdx === -1) continue;
    const selector = rawBlock.slice(0, openIdx).trim();
    const body = rawBlock.slice(openIdx + 1);
    if (!selector.includes(includeSnippet)) continue;
    if (excludeSnippet && selector.includes(excludeSnippet)) continue;
    const regex = /(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g;
    let match;
    while ((match = regex.exec(body)) !== null) {
      vars[match[1]] = match[2].toUpperCase();
    }
  }
  return vars;
}

// Convert a 6-digit hex color to WCAG 2.2 relative luminance (0 = black, 1 = white)
function relativeLuminance(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const toLinear = (c) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const css = stripComments(fs.readFileSync(tokensPath, "utf8"));

const lightBase = parseBlock(css, '[data-theme="light"]', '[data-calm="true"]');
const darkBase = {
  ...lightBase,
  ...parseBlock(css, '[data-theme="dark"]', '[data-calm="true"]')
};
const calmLight = {
  ...lightBase,
  ...parseBlock(css, '[data-calm="true"][data-theme="light"]')
};
const calmDark = {
  ...darkBase,
  ...parseBlock(css, '[data-calm="true"][data-theme="dark"]')
};

// Every text/background pair we use in the UI, with its WCAG AA minimum ratio
const pairs = [
  { label: "Primary text on page bg", fg: "--color-text-primary", bg: "--color-bg", min: 4.5 },
  { label: "Primary text on surface", fg: "--color-text-primary", bg: "--color-surface", min: 4.5 },
  { label: "Primary text on muted surface", fg: "--color-text-primary", bg: "--color-surface-muted", min: 4.5 },
  { label: "Secondary text on page bg", fg: "--color-text-secondary", bg: "--color-bg", min: 4.5 },
  { label: "Secondary text on surface", fg: "--color-text-secondary", bg: "--color-surface", min: 4.5 },
  { label: "Secondary text on muted surface", fg: "--color-text-secondary", bg: "--color-surface-muted", min: 4.5 },
  { label: "Button text on primary", fg: "--color-on-primary", bg: "--color-primary", min: 4.5 },
  { label: "Button text on primary hover", fg: "--color-on-primary", bg: "--color-primary-hover", min: 4.5 },
  { label: "Button text on secondary", fg: "--color-on-secondary", bg: "--color-secondary", min: 4.5 },
  { label: "Button text on emergency SOS", fg: "--color-on-emergency", bg: "--color-emergency", min: 4.5 },
  { label: "Button text on emergency hover", fg: "--color-on-emergency", bg: "--color-emergency-hover", min: 4.5 },
  { label: "Accent label on accent soft", fg: "--color-accent-text", bg: "--color-accent-soft", min: 4.5 },
  { label: "Sand text on warm sand", fg: "--color-sand-text", bg: "--color-sand", min: 4.5 },
  { label: "Warning text on warning soft", fg: "--color-warning-text", bg: "--color-warning-soft", min: 4.5 },
  { label: "Emergency icon/heading on soft", fg: "--color-emergency", bg: "--color-emergency-soft", min: 3.0 },
  { label: "Primary icon/large on surface", fg: "--color-primary", bg: "--color-surface", min: 3.0 },
  { label: "Accent decorative icon on surface", fg: "--color-accent", bg: "--color-surface", min: 3.0 },
  { label: "Success icon on surface", fg: "--color-success", bg: "--color-surface", min: 3.0 },
  { label: "Info icon on surface", fg: "--color-info", bg: "--color-surface", min: 3.0 },
  { label: "Warning icon on surface", fg: "--color-warning", bg: "--color-surface", min: 3.0 },
  { label: "Mood Great label on badge", fg: "--color-on-mood", bg: "--color-mood-great", min: 4.5 },
  { label: "Mood Good label on badge", fg: "--color-on-mood", bg: "--color-mood-good", min: 4.5 },
  { label: "Mood Okay label on badge", fg: "--color-on-mood", bg: "--color-mood-okay", min: 4.5 },
  { label: "Mood Down label on badge", fg: "--color-on-mood", bg: "--color-mood-down", min: 4.5 },
  { label: "Mood Struggling label on badge", fg: "--color-on-mood", bg: "--color-mood-struggling", min: 4.5 }
];

const themes = [
  { name: "Light", tokens: lightBase },
  { name: "Dark", tokens: darkBase },
  { name: "Calm Light", tokens: calmLight },
  { name: "Calm Dark", tokens: calmDark }
];

let failedCount = 0;

for (const theme of themes) {
  console.log(`\n### ${theme.name} Theme`);
  console.log("| Pair | Foreground | Background | Ratio | Min | Status |");
  console.log("| --- | --- | --- | --- | --- | --- |");

  for (const pair of pairs) {
    const fgHex = theme.tokens[pair.fg];
    const bgHex = theme.tokens[pair.bg];
    if (!fgHex || !bgHex) {
      console.log(`| ${pair.label} | ${fgHex ?? "MISSING"} | ${bgHex ?? "MISSING"} | - | ${pair.min}:1 | FAIL |`);
      failedCount += 1;
      continue;
    }

    const ratio = contrastRatio(fgHex, bgHex);
    const passed = ratio >= pair.min;
    if (!passed) failedCount += 1;

    console.log(
      `| ${pair.label} | \`${fgHex}\` | \`${bgHex}\` | ${ratio.toFixed(2)}:1 | ${pair.min}:1 | ${passed ? "PASS" : "FAIL"} |`
    );
  }
}

console.log("");
if (failedCount > 0) {
  console.error(`Contrast check failed: ${failedCount} pair(s) below WCAG 2.2 AA threshold.`);
  process.exit(1);
}

console.log("All checked token pairs pass WCAG 2.2 AA contrast thresholds.");
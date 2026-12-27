# Campus Companion Design System

## Design Goal

Campus Companion should feel **calm, safe, warm, and trustworthy**. It must never feel loud, neon, sterile, or clinical.

- **Single source of truth:** `apps/web/src/styles/tokens.css` defines CSS variables and `apps/web/src/styles/theme.css` maps them into Tailwind CSS 4 utilities.
- **No hardcoded hex values in components:** always use token classes such as `bg-surface`, `text-text-secondary`, `bg-primary`, `text-on-primary`, `bg-emergency`, or `bg-mood-great`.
- **Reserved red:** `--color-emergency` is reserved strictly for the SOS button, crisis sheet, and destructive actions. The SOS button is the only persistently red element on screen.
- **Gentle microcopy:** never guilt-trip students. Say "Welcome back, glad you're here" rather than "You missed 3 days".
- **Inclusive visuals:** pair icons/Lucide line art with warm SVG illustrations. Never use stock photos of distressed students.

## Themes & Accessibility Modes

| Mode | HTML Attributes | Behavior |
| --- | --- | --- |
| Light (default) | `data-theme="light"` | Soft sage-tinted background (`#F6F8F7`), white cards, muted teal/sage/lavender accents |
| Dark | `data-theme="dark"` | Deep teal-charcoal (`#101A1C`, never pure black); brighter accents use dark ink (`#101A1C`) on top |
| Calm Light / Calm Dark | `data-calm="true"` | Desaturated token overrides (~30% lower saturation), no gradients, no background blobs, no confetti, slower fade-only transitions |
| Dyslexia-Friendly Font | `data-font="dyslexia"` | Switches body and heading font stack to `Lexend` |

> **Why calm mode uses CSS variable overrides instead of `filter: saturate()` on `<html>`:** in CSS, applying `filter` to a root element breaks `position: fixed` overlays such as the emergency SOS sheet and modals. Overriding tokens keeps every overlay anchored properly.

## Typography, Shape & Motion

- **Fonts:** `Inter` (default), `Lexend` (optional dyslexia-friendly toggle in Settings), system fallbacks.
- **Scale:** `16px` (`1rem`) minimum body size, `1.6` line height.
- **Radii:** `16px` cards (`rounded-card`), `12px` buttons and inputs (`rounded-button`, `rounded-input`), `9999px` pills.
- **Touch targets:** minimum `44px x 44px` (`tap-target` utility).
- **Motion:** `240ms` ease-out (`360ms` fade-only in calm mode), fully respecting `prefers-reduced-motion: reduce`.
- **Gradients:** subtle and low-saturation only (`#F6F8F7` to `#E3F1F3` to `#ECEDF9` in light mode).

## Mood Scale (Colorblind-Safe)

Color is **never** the sole signal. Every mood badge pairs its token color with an emoji, a Lucide icon, and a text label.

| Mood | Token | Light Hex | Dark Hex | Ink Token |
| --- | --- | --- | --- | --- |
| Great | `--color-mood-great` | `#4FA38F` | `#5FB09D` | `--color-on-mood` |
| Good | `--color-mood-good` | `#8CC0A5` | `#8CC0A5` | `--color-on-mood` |
| Okay | `--color-mood-okay` | `#E3C77A` | `#DFC57B` | `--color-on-mood` |
| Down | `--color-mood-down` | `#E7A27C` | `#E19E7A` | `--color-on-mood` |
| Struggling | `--color-mood-struggling` | `#C98BA3` | `#C88FA6` | `--color-on-mood` |

## Verified WCAG 2.2 AA Contrast Ratios

Body text requires at least **4.5:1**. Large text, UI icons, and decorative accents require at least **3.0:1**. Accent lavender (`#7A7FC9`) and warning amber (`#B7791F`) are **never** used directly for small body text; use `--color-accent-text` and `--color-warning-text` for small labels.

Re-run this audit anytime with:

```bash
npm run check:contrast
```

### Light Theme

| Pair | Foreground | Background | Ratio | Min | Status |
| --- | --- | --- | --- | --- | --- |
| Primary text on page bg | `#1F2933` | `#F6F8F7` | 13.83:1 | 4.5:1 | PASS |
| Primary text on surface | `#1F2933` | `#FFFFFF` | 14.76:1 | 4.5:1 | PASS |
| Primary text on muted surface | `#1F2933` | `#EEF3F1` | 13.16:1 | 4.5:1 | PASS |
| Secondary text on page bg | `#52606D` | `#F6F8F7` | 6.05:1 | 4.5:1 | PASS |
| Secondary text on surface | `#52606D` | `#FFFFFF` | 6.46:1 | 4.5:1 | PASS |
| Secondary text on muted surface | `#52606D` | `#EEF3F1` | 5.76:1 | 4.5:1 | PASS |
| Button text on primary | `#FFFFFF` | `#2A7F8E` | 4.64:1 | 4.5:1 | PASS |
| Button text on primary hover | `#FFFFFF` | `#226A77` | 6.18:1 | 4.5:1 | PASS |
| Button text on secondary | `#FFFFFF` | `#3F7D63` | 4.86:1 | 4.5:1 | PASS |
| Button text on emergency SOS | `#FFFFFF` | `#B54A3F` | 5.23:1 | 4.5:1 | PASS |
| Button text on emergency hover | `#FFFFFF` | `#963B32` | 7.07:1 | 4.5:1 | PASS |
| Accent label on accent soft | `#4F5499` | `#ECEDF9` | 5.90:1 | 4.5:1 | PASS |
| Sand text on warm sand | `#5A4636` | `#F5E6D8` | 7.27:1 | 4.5:1 | PASS |
| Warning text on warning soft | `#855613` | `#FAF1E1` | 5.61:1 | 4.5:1 | PASS |
| Emergency icon/heading on soft | `#B54A3F` | `#FBECEA` | 4.55:1 | 3.0:1 | PASS |
| Primary icon/large on surface | `#2A7F8E` | `#FFFFFF` | 4.64:1 | 3.0:1 | PASS |
| Accent decorative icon on surface | `#7A7FC9` | `#FFFFFF` | 3.68:1 | 3.0:1 | PASS |
| Success icon on surface | `#3F8F6B` | `#FFFFFF` | 3.92:1 | 3.0:1 | PASS |
| Info icon on surface | `#3B7DA8` | `#FFFFFF` | 4.48:1 | 3.0:1 | PASS |
| Warning icon on surface | `#B7791F` | `#FFFFFF` | 3.64:1 | 3.0:1 | PASS |
| Mood Great label on badge | `#1F2933` | `#4FA38F` | 4.90:1 | 4.5:1 | PASS |
| Mood Good label on badge | `#1F2933` | `#8CC0A5` | 7.17:1 | 4.5:1 | PASS |
| Mood Okay label on badge | `#1F2933` | `#E3C77A` | 8.93:1 | 4.5:1 | PASS |
| Mood Down label on badge | `#1F2933` | `#E7A27C` | 6.93:1 | 4.5:1 | PASS |
| Mood Struggling label on badge | `#1F2933` | `#C98BA3` | 5.41:1 | 4.5:1 | PASS |

### Dark Theme

| Pair | Foreground | Background | Ratio | Min | Status |
| --- | --- | --- | --- | --- | --- |
| Primary text on page bg | `#E6EEEC` | `#101A1C` | 15.01:1 | 4.5:1 | PASS |
| Primary text on surface | `#E6EEEC` | `#172326` | 13.65:1 | 4.5:1 | PASS |
| Primary text on muted surface | `#E6EEEC` | `#1E2E32` | 11.93:1 | 4.5:1 | PASS |
| Secondary text on page bg | `#9FB3B8` | `#101A1C` | 8.10:1 | 4.5:1 | PASS |
| Secondary text on surface | `#9FB3B8` | `#172326` | 7.37:1 | 4.5:1 | PASS |
| Secondary text on muted surface | `#9FB3B8` | `#1E2E32` | 6.44:1 | 4.5:1 | PASS |
| Button text on primary | `#101A1C` | `#5BB5C2` | 7.44:1 | 4.5:1 | PASS |
| Button text on primary hover | `#101A1C` | `#73C4D0` | 8.88:1 | 4.5:1 | PASS |
| Button text on secondary | `#101A1C` | `#6FBF9A` | 8.09:1 | 4.5:1 | PASS |
| Button text on emergency SOS | `#101A1C` | `#E0786C` | 5.96:1 | 4.5:1 | PASS |
| Button text on emergency hover | `#101A1C` | `#E99186` | 7.47:1 | 4.5:1 | PASS |
| Accent label on accent soft | `#B8BCEF` | `#242640` | 8.05:1 | 4.5:1 | PASS |
| Sand text on warm sand | `#E6D6C5` | `#2F2822` | 10.22:1 | 4.5:1 | PASS |
| Warning text on warning soft | `#EAC47F` | `#332917` | 8.64:1 | 4.5:1 | PASS |
| Emergency icon/heading on soft | `#E0786C` | `#3A201E` | 5.03:1 | 3.0:1 | PASS |
| Primary icon/large on surface | `#5BB5C2` | `#172326` | 6.77:1 | 3.0:1 | PASS |
| Accent decorative icon on surface | `#A3A8E8` | `#172326` | 7.15:1 | 3.0:1 | PASS |
| Success icon on surface | `#6FBF9A` | `#172326` | 7.35:1 | 3.0:1 | PASS |
| Info icon on surface | `#6DB0DC` | `#172326` | 6.82:1 | 3.0:1 | PASS |
| Warning icon on surface | `#E0B262` | `#172326` | 8.21:1 | 3.0:1 | PASS |
| Mood Great label on badge | `#101A1C` | `#5FB09D` | 6.90:1 | 4.5:1 | PASS |
| Mood Good label on badge | `#101A1C` | `#8CC0A5` | 8.59:1 | 4.5:1 | PASS |
| Mood Okay label on badge | `#101A1C` | `#DFC57B` | 10.46:1 | 4.5:1 | PASS |
| Mood Down label on badge | `#101A1C` | `#E19E7A` | 7.90:1 | 4.5:1 | PASS |
| Mood Struggling label on badge | `#101A1C` | `#C88FA6` | 6.69:1 | 4.5:1 | PASS |

### Calm Light Theme

| Pair | Foreground | Background | Ratio | Min | Status |
| --- | --- | --- | --- | --- | --- |
| Primary text on page bg | `#1F2933` | `#F4F5F5` | 13.51:1 | 4.5:1 | PASS |
| Primary text on surface | `#1F2933` | `#FAFBFB` | 14.23:1 | 4.5:1 | PASS |
| Primary text on muted surface | `#1F2933` | `#ECEFEF` | 12.76:1 | 4.5:1 | PASS |
| Secondary text on page bg | `#52606D` | `#F4F5F5` | 5.91:1 | 4.5:1 | PASS |
| Secondary text on surface | `#52606D` | `#FAFBFB` | 6.23:1 | 4.5:1 | PASS |
| Secondary text on muted surface | `#52606D` | `#ECEFEF` | 5.58:1 | 4.5:1 | PASS |
| Button text on primary | `#FFFFFF` | `#3D737D` | 5.32:1 | 4.5:1 | PASS |
| Button text on primary hover | `#FFFFFF` | `#336068` | 6.97:1 | 4.5:1 | PASS |
| Button text on secondary | `#FFFFFF` | `#4D7463` | 5.26:1 | 4.5:1 | PASS |
| Button text on emergency SOS | `#FFFFFF` | `#A25A53` | 5.09:1 | 4.5:1 | PASS |
| Button text on emergency hover | `#FFFFFF` | `#8C4D47` | 6.43:1 | 4.5:1 | PASS |
| Accent label on accent soft | `#595D87` | `#EDEEF5` | 5.43:1 | 4.5:1 | PASS |
| Sand text on warm sand | `#5A4636` | `#EFE6DD` | 7.20:1 | 4.5:1 | PASS |
| Warning text on warning soft | `#855613` | `#FAF1E1` | 5.61:1 | 4.5:1 | PASS |
| Emergency icon/heading on soft | `#A25A53` | `#F3E9E8` | 4.28:1 | 3.0:1 | PASS |
| Primary icon/large on surface | `#3D737D` | `#FAFBFB` | 5.13:1 | 3.0:1 | PASS |
| Accent decorative icon on surface | `#8286B2` | `#FAFBFB` | 3.37:1 | 3.0:1 | PASS |
| Success icon on surface | `#3F8F6B` | `#FAFBFB` | 3.78:1 | 3.0:1 | PASS |
| Info icon on surface | `#3B7DA8` | `#FAFBFB` | 4.32:1 | 3.0:1 | PASS |
| Warning icon on surface | `#B7791F` | `#FAFBFB` | 3.51:1 | 3.0:1 | PASS |
| Mood Great label on badge | `#1F2933` | `#4FA38F` | 4.90:1 | 4.5:1 | PASS |
| Mood Good label on badge | `#1F2933` | `#8CC0A5` | 7.17:1 | 4.5:1 | PASS |
| Mood Okay label on badge | `#1F2933` | `#E3C77A` | 8.93:1 | 4.5:1 | PASS |
| Mood Down label on badge | `#1F2933` | `#E7A27C` | 6.93:1 | 4.5:1 | PASS |
| Mood Struggling label on badge | `#1F2933` | `#C98BA3` | 5.41:1 | 4.5:1 | PASS |

### Calm Dark Theme

| Pair | Foreground | Background | Ratio | Min | Status |
| --- | --- | --- | --- | --- | --- |
| Primary text on page bg | `#E6EEEC` | `#13191A` | 15.07:1 | 4.5:1 | PASS |
| Primary text on surface | `#E6EEEC` | `#1A2224` | 13.72:1 | 4.5:1 | PASS |
| Primary text on muted surface | `#E6EEEC` | `#212C2E` | 12.16:1 | 4.5:1 | PASS |
| Secondary text on page bg | `#9FB3B8` | `#13191A` | 8.14:1 | 4.5:1 | PASS |
| Secondary text on surface | `#9FB3B8` | `#1A2224` | 7.41:1 | 4.5:1 | PASS |
| Secondary text on muted surface | `#9FB3B8` | `#212C2E` | 6.57:1 | 4.5:1 | PASS |
| Button text on primary | `#101A1C` | `#6DA4AD` | 6.37:1 | 4.5:1 | PASS |
| Button text on primary hover | `#101A1C` | `#7EB1B9` | 7.48:1 | 4.5:1 | PASS |
| Button text on secondary | `#101A1C` | `#7AAA94` | 6.75:1 | 4.5:1 | PASS |
| Button text on emergency SOS | `#101A1C` | `#C9827A` | 5.86:1 | 4.5:1 | PASS |
| Button text on emergency hover | `#101A1C` | `#D4938B` | 7.03:1 | 4.5:1 | PASS |
| Accent label on accent soft | `#B9BCD6` | `#262735` | 7.88:1 | 4.5:1 | PASS |
| Sand text on warm sand | `#E6D6C5` | `#2F2822` | 10.22:1 | 4.5:1 | PASS |
| Warning text on warning soft | `#EAC47F` | `#332917` | 8.64:1 | 4.5:1 | PASS |
| Emergency icon/heading on soft | `#C9827A` | `#332524` | 4.86:1 | 3.0:1 | PASS |
| Primary icon/large on surface | `#6DA4AD` | `#1A2224` | 5.83:1 | 3.0:1 | PASS |
| Accent decorative icon on surface | `#A5A8C9` | `#1A2224` | 6.97:1 | 3.0:1 | PASS |
| Success icon on surface | `#6FBF9A` | `#1A2224` | 7.39:1 | 3.0:1 | PASS |
| Info icon on surface | `#6DB0DC` | `#1A2224` | 6.85:1 | 3.0:1 | PASS |
| Warning icon on surface | `#E0B262` | `#1A2224` | 8.25:1 | 3.0:1 | PASS |
| Mood Great label on badge | `#101A1C` | `#5FB09D` | 6.90:1 | 4.5:1 | PASS |
| Mood Good label on badge | `#101A1C` | `#8CC0A5` | 8.59:1 | 4.5:1 | PASS |
| Mood Okay label on badge | `#101A1C` | `#DFC57B` | 10.46:1 | 4.5:1 | PASS |
| Mood Down label on badge | `#101A1C` | `#E19E7A` | 7.90:1 | 4.5:1 | PASS |
| Mood Struggling label on badge | `#101A1C` | `#C88FA6` | 6.69:1 | 4.5:1 | PASS |

## Microcopy Guidelines

- **Avoid:** "You missed 3 days", "Streak broken!", "Non-compliant", "Patient".
- **Use:** "Welcome back, glad you're here", "Pick up whenever you're ready", "How are you holding up today?", "Student", "Support".
- **Privacy honesty:** never write "100% anonymous and untraceable". Explain accurately that peer circles hide identities behind handles, counselor notes are visible only to that counselor, and crisis alerts happen only with prior opt-in (except where safety or law requires).
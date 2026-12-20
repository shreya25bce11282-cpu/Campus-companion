# Campus Companion

A privacy-first, calm, and secure mental wellness platform built for first-year college students in India navigating homesickness, exam stress, hostel life, and social adjustment.

> **Important safety notice:** Campus Companion is a wellness support tool, not a substitute for professional medical or psychological care. If you or someone around you is in immediate danger, call **112** (India Emergency Services) or **14416** (Tele-MANAS, national mental health helpline) right away.

## Key Capabilities

- **Security by design:** argon2id password hashing, college-domain signup restriction, email verification, optional TOTP 2FA, account lockout, 15-minute access JWT + rotating `httpOnly` `SameSite=strict` refresh cookies with reuse detection, RBAC, IDOR protections, CSRF protection, Redis rate limiting, and audit logging.
- **Privacy & encryption:** journal entries and AI chat transcripts encrypted at rest using AES-256-GCM envelope encryption (per-user data keys wrapped by a master env key), anonymous peer handles, k-anonymity analytics (minimum group size of 10), one-click JSON data export, and permanent account deletion aligned with India's DPDP Act 2023.
- **Crisis-first AI companion:** every message passes through a deterministic crisis detector **before** reaching Anthropic Claude. Triggered messages bypass normal chat and surface verified helplines, campus counselor config details, `112`, and optional trusted-contact alerts.
- **Core wellness features:** daily mood check-ins, real streaks, encrypted journal with heatmap and trend charts, PDF export, real-time anonymous peer circles (Socket.IO), buddy matching, transactional counseling booking, resource library, and offline-capable SOS sheet.
- **Guided tools & campus life:** breathing orb (box and 4-7-8), 5-4-3-2-1 grounding, body scan, PMR, gratitude journal, CBT thought records, mood-linked Pomodoro, exam countdown, burnout risk score, sleep/habit tracker, future-self letters, wins wall, anonymous mentor Q&A, campus events with `.ics` export, and `Ctrl+K` command palette.
- **Multi-language & accessible:** English, Hindi, Bengali, Tamil, and Marathi; light, dark, and low-stimulation calm modes; optional Lexend dyslexia-friendly font; WCAG 2.2 AA contrast verification script; installable PWA with offline emergency and breathing tools.

## Architecture Overview

```mermaid
flowchart LR
  subgraph Client["Student Browser / PWA (React 19 + Vite)"]
    UI["Pages & Design System"]
    SW["Service Worker (Offline SOS & Breathing)"]
  end

  subgraph API["Backend API (Node.js + Express + TS)"]
    MW["Helmet, CSP, CORS, CSRF, Rate Limit, JWT/RBAC"]
    CD["Crisis Detector (Pre-AI Gate)"]
    SVC["Domain Services & AES-256-GCM Crypto"]
    IO["Socket.IO Peer Circles"]
    JOB["Redis Job Queue"]
  end

  subgraph Data["Data & External Services"]
    PG[("PostgreSQL (Prisma)")]
    RD[("Redis (Blacklist, Limits, Queue)")]
    CL["Anthropic Claude API"]
    EM["SMTP / Mailpit / Resend"]
  end

  UI -->|HTTPS + Cookies + CSRF| MW
  UI -->|WebSocket| IO
  UI --> SW
  MW --> CD
  CD -->|Safe| SVC
  CD -->|Crisis detected| UI
  SVC --> PG
  SVC --> RD
  SVC --> CL
  SVC --> EM
  IO --> PG
  IO --> RD
  JOB --> RD
  JOB --> EM
```

## Monorepo Layout

| Path | Responsibility |
| --- | --- |
| `apps/web` | React 19, Vite, Tailwind CSS 4, Radix UI, Framer Motion, PWA |
| `apps/api` | Express, Prisma, Redis, Socket.IO, Anthropic Claude integration |
| `packages/shared` | Shared Zod validation schemas, constants, and TypeScript types |
| `scripts` | Utility scripts such as WCAG contrast verification |
| `e2e` | Playwright end-to-end tests |
| `docs` | Design system, threat model, architecture, privacy draft, deployment guide |

## Local Development Setup

1. **Use Node.js 22 LTS** (`nvm use`) and make sure Docker is running.
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. **Create your local env file:**
   ```bash
   cp .env.example .env
   ```
   Update `ENCRYPTION_MASTER_KEY` with a real 32-byte hex key:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. **Start PostgreSQL, Redis, and Mailpit:**
   ```bash
   docker compose up -d
   ```
5. **Generate Prisma client, run migrations, and seed sample data:**
   ```bash
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```
6. **Run API and Web together:**
   ```bash
   npm run dev
   ```
   - Web app: `http://localhost:5173`
   - API health: `http://localhost:4000/api/health`
   - Local email inbox (Mailpit): `http://localhost:8025`

## Key Environment Variables

See `.env.example` for the full list.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` / `DIRECT_URL` | PostgreSQL connection strings (pooled and direct for migrations) |
| `REDIS_URL` | Redis URL for rate limiting, token blacklist, and job queue |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Secrets for signing 15-minute access and rotating refresh JWTs |
| `CSRF_SECRET` | Secret for double-submit CSRF tokens |
| `ENCRYPTION_MASTER_KEY` | 64-hex-character (32-byte) AES-256-GCM master key for envelope encryption |
| `ALLOWED_EMAIL_DOMAINS` | Comma-separated college email domains allowed during signup |
| `ANTHROPIC_API_KEY` | Backend-only key for Claude AI companion (blank uses safe fallback) |
| `SMTP_HOST` / `SMTP_PORT` / `EMAIL_FROM` | Email delivery settings (`localhost:1025` with Mailpit in dev) |
| `NATIONAL_MENTAL_HEALTH_HELPLINE_NUMBER` | Defaults to verified `14416` (Tele-MANAS) |
| `NATIONAL_EMERGENCY_NUMBER` | Defaults to verified `112` |
| `CAMPUS_COUNSELOR_*` / `CAMPUS_SECURITY_PHONE` | College-specific numbers (admin warning shown while blank) |
| `MIN_ANALYTICS_GROUP_SIZE` | Minimum group size for admin analytics (default `10`) |

## Useful Commands

| Command | Action |
| --- | --- |
| `npm run dev` | Start API and web dev servers together |
| `npm run build` | Build shared package, API, and web app |
| `npm run typecheck` | Run strict TypeScript checks across workspaces |
| `npm run test` | Run Vitest unit and API integration tests |
| `npm run test:e2e` | Run Playwright end-to-end tests |
| `npm run check:contrast` | Verify WCAG 2.2 AA contrast ratios for theme tokens |
| `npm run audit:deps` | Run `npm audit --audit-level=high` |

## Documentation

- [Design System](docs/design-system.md)
- [Architecture & Data Flow](docs/architecture.md)
- [Threat Model (STRIDE)](docs/threat-model.md)
- [Privacy Policy Draft (DPDP Act 2023)](docs/privacy-policy-draft.md)
- [Security Policy](SECURITY.md)
- [Free-Tier Deployment Guide](docs/deployment.md)

## License

MIT (replace or adjust before institutional deployment).
# Campus Companion

A front-end prototype for a mental wellness platform aimed at first-year college students dealing with homesickness, academic pressure, hostel life and social adjustment.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)

> **Status:** UI prototype. The screens, navigation and visualisations are implemented with sample data. There is no backend or authentication yet, and the check-in chat uses simple keyword-based replies as a placeholder for a future AI companion.

## Screens

- **Landing:** introduction and entry point.
- **Dashboard:** daily mood check-in and a short conversational check-in chat.
- **Mood Journal:** mood history visualised with Recharts.
- **Peer Support:** hostel circles and peer groups.
- **Counselling Hub:** browse counsellors and session types.
- **Emergency Support:** quick access to crisis resources.
- **Resource Library:** guides on homesickness, stress and time management.

## Tech stack

React 19, TypeScript, Vite 7, Tailwind CSS 4, Radix UI primitives, Recharts, Lucide icons and Sonner for notifications.

## Getting started

Requires Node.js 18 or newer.

```bash
git clone https://github.com/shreya25bce11282-cpu/Campus-companion.git
cd Campus-companion
npm install
npm run dev
```

Open http://localhost:3000. To create a production build:

```bash
npm run build
npm run preview
```

## Project structure

```
Campus-companion/
  src/            app entry (App.tsx, main.tsx) and shared types
  components/     screen components and the ui/ component library
  styles/         global styles
```

## Roadmap

- Replace the rule-based chat with a real AI companion.
- Add persistence and authentication.
- Connect counselling booking to a real scheduling backend.

## Author

Built by [Shreya Adhikary](https://github.com/shreya25bce11282-cpu).

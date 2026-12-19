# Campus Companion

A front-end prototype for a mental wellness platform aimed at first-year college students dealing with homesickness, academic pressure, hostel life and social adjustment.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)


<img width="1903" height="915" alt="image" src="https://github.com/user-attachments/assets/d073eae6-1673-41c0-a1cc-c67630b9dac0" />
<img width="759" height="917" alt="image" src="https://github.com/user-attachments/assets/f71bab77-bbe7-4928-beb1-1fcdba8fd891" />
<img width="731" height="924" alt="image" src="https://github.com/user-attachments/assets/e003fcd9-411c-42c7-8b18-6edb9e86a868" />
<img width="507" height="925" alt="image" src="https://github.com/user-attachments/assets/b7a36595-4ead-444c-b801-cbbe0db6700f" />
<img width="545" height="920" alt="image" src="https://github.com/user-attachments/assets/96168deb-743f-480a-bbc1-a34a394e6a2d" />
<img width="524" height="924" alt="image" src="https://github.com/user-attachments/assets/2096a0fa-de62-4c2a-af05-49bf651c4000" />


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

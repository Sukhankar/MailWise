# MailWise web app

The React front end for [MailWise](../README.md). Built with React 19, Vite and Material UI.

## Setup

```sh
cp .env.example .env
npm install
npm run dev        # http://localhost:5173
```

`.env` sets the backend address:

```env
VITE_API_URL=http://localhost:8080/api/email/generate
```

The app derives the other endpoints from it (`/stream`, `/options`, `../refine/stream`, `../summarize`, and `/health` on the same host). A production build (`npm run build`) stops with an error if `VITE_API_URL` is not set, so a deployed site can never point at localhost by mistake.

## Scripts

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Development server with hot reload |
| `npm run lint` | ESLint |
| `npm test` | Vitest (jsdom) |
| `npm run build` | Production build in `dist/` |

## Where things are

| Path | Contents |
| :--- | :--- |
| `src/App.jsx` | Page layout, requests, keyboard shortcuts (Ctrl/⌘+Enter to generate, Esc to stop) |
| `src/components/` | Email input, options bar, reply panel, summary panel, History drawer, My style dialog |
| `src/useStreamingRequest.js`, `src/sse.js` | Streaming requests and server-sent events parsing |
| `src/history.js`, `src/style.js` | What is saved in `localStorage`: last 20 replies, name and style notes |
| `src/placeholders.js` | Finds `[placeholders]` in a reply for the "fill in before sending" reminder |
| `src/theme.js` | Light and dark themes; follows the system setting until you choose one |
| `public/privacy.html` | The privacy policy page |

## Notes

- Saved data (history, My style, theme) stays in the browser and is never sent to the server except as part of a request you make.
- The first request after the backend has been idle can take up to a minute. The app checks `/health` on load and shows "Waking up the server" if a reply has not started after 5 seconds.

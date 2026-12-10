# MailWise Web UI

React + Vite + Material UI frontend for MailWise.

## Configuration

Copy `.env.example` to `.env` and set the backend generate endpoint:

```sh
cp .env.example .env
```

```env
VITE_API_URL=http://localhost:8080/api/email/generate
```

The UI appends `/stream` (`POST /api/email/generate/stream`) for SSE streaming.

## Scripts

```sh
npm install
npm run dev     # Start dev server (http://localhost:5173)
npm run lint    # Run ESLint
npm run build   # Production build to dist/
```

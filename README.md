# MailWise

AI email reply and draft generator backed by Spring Boot and the Google Gemini API, with a React web UI and a Gmail Chrome extension.

## Project Structure

- `email-writer-sb/` — Spring Boot 3 (Java 17) REST + SSE backend
- `email_frontend/` — React + Vite + MUI web UI
- `email-ext-chrome/` — Chrome Extension (Manifest V3) for Gmail

## Features

- **Reply & Compose Modes:** Generate replies to pasted/thread emails (`reply`) or new emails from a subject/notes (`compose`).
- **Controls:** Optional tone (`professional`, `casual`, `friendly`), length (`short`, `medium`, `detailed`), and quick-action intents (`accept`, `decline`, `more_info`, `follow_up`).
- **Streaming Web UI:** Streams replies token-by-token over SSE (`POST /api/email/generate/stream`) with a Stop button, editable output, character count, and clipboard copy notification.
- **Gmail Integration:** Injects controls into Gmail compose/reply toolbars, reads the last 3 messages for inline replies, keeps user drafts/signatures intact on Regenerate, and displays inline errors.
- **Security & Reliability:** `x-goog-api-key` header auth, `systemInstruction` prompt isolation, Bean Validation, configurable CORS allowlist, per-IP rate limiting (20 req/min on `/api/**`), and structured JSON error responses.

## API Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `POST` | `/api/email/generate` | Returns the full generated reply as plain text. |
| `POST` | `/api/email/generate/stream` | Streams SSE events (`{"text":"..."}`, `event:error`, `event:done`). |
| `GET` | `/health` | Health check returning `{"status":"ok"}` (not rate-limited). |

## Local Setup

### 1. Backend (`email-writer-sb/`)

`GEMINI_URL` must be the bare `:generateContent` endpoint without `?key=` (the key is sent via the `x-goog-api-key` header):

```sh
cd email-writer-sb
cp .env.example .env   # then put your key in .env (it is gitignored)
./mvnw spring-boot:run
```

Environment variables with the same names override `.env`, which is how Render is configured.

Run the backend test suite:

```sh
cd email-writer-sb
./mvnw test
```

### 2. Frontend (`email_frontend/`)

```sh
cd email_frontend
cp .env.example .env
npm install
npm run dev
```

Update `VITE_API_URL` in `email_frontend/.env` to target a local or deployed backend.

### 3. Chrome Extension (`email-ext-chrome/extension/`)

1. Open `chrome://extensions/` and enable **Developer mode**.
2. Click **Load unpacked** and select `email-ext-chrome/extension/`.
3. To point the extension at a local backend instead of Render, update `API_URL` at the top of `email-ext-chrome/extension/content.js`.

## Deployment

- **Backend (Render):** `https://demo-deployment-latest-9em1.onrender.com`
- **Frontend (Vercel):** [MailWise Live](https://mail-wise.vercel.app/)
- **Extension (Edge Add-ons):** [ReplyWise](https://microsoftedge.microsoft.com/addons/detail/replywise/mnolfmlcjobggbncpedngnkfplojjflj)

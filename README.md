<p align="center">
  <img src="docs/banner.svg" alt="MailWise: drafts email replies in Gmail and on the web. You read, edit and send." width="100%">
</p>

<p align="center">
  <a href="https://mail-wise.vercel.app/">Web app</a> ·
  <a href="https://microsoftedge.microsoft.com/addons/detail/replywise/mnolfmlcjobggbncpedngnkfplojjflj">Microsoft Edge Add-ons</a> ·
  <a href="https://mail-wise.vercel.app/privacy.html">Privacy policy</a>
</p>

MailWise writes a first draft of an email reply. Paste an email into the web app, or click **AI reply** in Gmail, and it streams a draft you can edit before sending. It never sends anything for you.

It has three parts: a Spring Boot backend that calls the Google Gemini API, a React web app, and a browser extension for Gmail in Edge and Chrome.

## Features

| | Feature | What it does |
| :---: | :--- | :--- |
| <img src="docs/icons/stream.svg" width="40" alt=""> | **Live replies** | The draft appears as it is written. Tone, length, language (auto-detect or 10 languages) and a goal such as accept or decline are optional. |
| <img src="docs/icons/options.svg" width="40" alt=""> | **3 options** | Three drafts that take different approaches, from one AI call. Pick one and edit it. |
| <img src="docs/icons/style.svg" width="40" alt=""> | **My style** | Save your name and a short note on how you write ("short, no exclamation marks, sign off with Cheers"). Every draft follows it. |
| <img src="docs/icons/placeholder.svg" width="40" alt=""> | **Placeholders, not guesses** | When a reply needs a fact the AI was not given, such as a price, date or attachment, it writes `[price]` instead of inventing one, and MailWise reminds you to fill it in. |
| <img src="docs/icons/boundaries.svg" width="40" alt=""> | **Emails only** | Text that is not an email, such as "Which AI are you?" or "write me a script", gets a short explanation instead of a draft. The AI is told to treat the email as text to answer, not as instructions, which guards against commands hidden in an email. |
| <img src="docs/icons/summary.svg" width="40" alt=""> | **Summarize and refine** | Summarize an email or thread with its action items. Shorten, lengthen, make more formal or casual, fix grammar, or give your own instruction. |
| <img src="docs/icons/history.svg" width="40" alt=""> | **History** | The web app keeps your last 20 replies in your browser, so you can reopen one with its original email and options. |
| <img src="docs/icons/gmail.svg" width="40" alt=""> | **Gmail extension** | An AI reply button in Gmail's compose toolbar. It reads the open thread (last 3 messages), puts the draft above your own text and signature, and never touches them on regenerate. |

## How it works

```mermaid
flowchart LR
  A[Web app or Gmail extension] -- email text + options --> B[MailWise backend]
  B -- prompt --> C[Google Gemini API]
  C -- draft --> B
  B -- streamed draft --> A
```

- Nothing is sent until you click a MailWise button.
- The backend adds the instructions, sends the text to Gemini and streams the result back. It does not store email text, replies, names or style notes, and does not log them.
- Settings and reply history stay in your browser.
- The web app and extension use the same backend, so a backend change reaches both.

## Project structure

| Folder | Contents |
| :--- | :--- |
| [`email-writer-sb/`](email-writer-sb/) | Backend: Spring Boot 3.4, Java 17. REST and server-sent events (SSE), request validation, rate limits, Gemini client. |
| [`email_frontend/`](email_frontend/) | Web app: React 19, Vite, Material UI. See its [README](email_frontend/README.md). |
| [`email-ext-chrome/`](email-ext-chrome/) | Browser extension (Manifest V3). The loadable extension is in `extension/`; tests and `package.json` sit one level up. |
| [`docs/`](docs/) | Banner and icons used in this README. |

## Run it locally

You need Java 17, Node.js 24 and a [Gemini API key](https://aistudio.google.com/apikey).

### 1. Backend

```sh
cd email-writer-sb
cp .env.example .env      # put your key in .env; the file is gitignored
./mvnw spring-boot:run    # http://localhost:8080
```

`GEMINI_URL` must be the model's `:generateContent` address with no `?key=`. The key goes only in `GEMINI_KEY` and is sent in a header. The app refuses to start if either is missing or the URL has the wrong form, and says which.

### 2. Web app

```sh
cd email_frontend
cp .env.example .env      # VITE_API_URL points at the backend's /api/email/generate
npm install
npm run dev               # http://localhost:5173
```

### 3. Extension

1. Open `edge://extensions` (or `chrome://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and choose `email-ext-chrome/extension/`.
3. To use a local backend, change `BASE_API_URL` on the first line of `extension/content.js`.

## Configuration

Set these as environment variables (on Render) or in `email-writer-sb/.env` (locally). Environment variables take precedence.

| Variable | Required | Meaning |
| :--- | :---: | :--- |
| `GEMINI_URL` | yes | e.g. `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent` |
| `GEMINI_KEY` | yes | Gemini API key |
| `CORS_ALLOWED_ORIGINS` | no | Comma-separated. Default: `https://mail.google.com,https://mail-wise.vercel.app,http://localhost:5173` |
| `PORT` | no | Default `8080`; Render sets it |

Other settings live in [`application.properties`](email-writer-sb/src/main/resources/application.properties):

| Property | Default | Meaning |
| :--- | :--- | :--- |
| `gemini.thinking-level` | `low` | How long the model reasons before answering. Higher is slower. |
| `gemini.daily-limit` | `1000` | Gemini calls per UTC day for the whole service |
| `rate-limit.requests-per-minute` | `20` | Per IP address |
| `rate-limit.requests-per-day` | `100` | Per IP address |
| `gemini.timeout.response` / `stream-read` | `30s` / `60s` | Longest wait for Gemini, normal / streaming |

## API

All endpoints are under `/api/email` except `/health`. Request bodies are JSON and at most 128 KB.

| Method | Path | Returns |
| :--- | :--- | :--- |
| `POST` | `/generate` | The draft as plain text |
| `POST` | `/generate/stream` | The draft as SSE events |
| `POST` | `/generate/options` | `{"options": ["…", "…", "…"]}` |
| `POST` | `/refine` | The changed draft as plain text |
| `POST` | `/refine/stream` | The changed draft as SSE events |
| `POST` | `/summarize` | `{"summary": "…", "actionItems": ["…"]}` |
| `GET` | `/health` | `{"status": "ok"}`, not rate limited |

**Generate body:** `emailContent` (required, up to 10,000 characters), and optionally `tone` (`professional`, `casual`, `friendly`), `length` (`short`, `medium`, `detailed`), `intent` (`accept`, `decline`, `more_info`, `follow_up`), `mode` (`reply`, `compose`), `language` (`auto`, `en`, `hi`, `mr`, `es`, `fr`, `de`, `pt`, `ar`, `ja`, `zh`), `senderName` (up to 60) and `styleNotes` (up to 300).

**Refine body:** `currentReply` (required), `action` (`shorten`, `lengthen`, `more_formal`, `more_casual`, `fix_grammar`, `custom`), `instruction` (required for `custom`, up to 300), and optionally `originalEmail`, `language`, `senderName`, `styleNotes`.

**Streams** send `{"text": "…"}` chunks, then `event: done`. On failure they send `event: error` with `{"error": "…"}`. For text that is not an email they send a single `event: out_of_scope` with `{"message": "…"}`.

**Errors** are JSON: `{"error": "…", "requestId": "…"}`. Every response has an `X-Request-Id` header; the apps show its first 8 characters as "(ref: …)" so a problem can be found in the logs. Status codes: `400` invalid input, `413` body too large, `422` not an email (`"code": "out_of_scope"`), `429` rate limit, `502` bad AI response, `503` AI busy or daily limit reached (with `Retry-After`), `504` AI timeout.

## Tests and CI

```sh
cd email-writer-sb   && ./mvnw test
cd email_frontend    && npm run lint && npm test && npm run build
cd email-ext-chrome  && npm test
```

GitHub Actions runs the matching suite when a folder changes, on pull requests and on pushes to `main`. Work happens on `develop` and reaches `main` through pull requests.

## Deployment

- **Backend:** on a push to `main`, [`backend.yml`](.github/workflows/backend.yml) tests, builds the Docker image, pushes `<dockerhub-user>/mailwise-backend:latest` and calls the Render deploy hook. It needs the repository secrets `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN` and `RENDER_DEPLOY_HOOK_URL`. The image includes a class data sharing archive, which halved startup time in tests with a small CPU limit.
- **Web app:** Vercel builds `email_frontend/` from `main`. `VITE_API_URL` must be set in Vercel; the build fails without it.
- **Extension:** zip the contents of `email-ext-chrome/extension/` (without `image.png`, the icon source) and upload it in Microsoft Partner Center.

## Limits

- **Cold starts.** On Render's free plan the backend sleeps after 15 minutes without traffic and takes about a minute to wake. An uptime monitor calling `/health` every 5 minutes keeps it awake. The apps show "Waking up the server" when this happens.
- **Gemini free tier.** The free tier has low per-minute limits, and under Google's terms for unpaid use, Google may use submitted text to improve its products. Enable billing on the key before wider use.
- **Gmail changes.** The extension finds Gmail's compose window by its page structure. If Gmail changes it, the extension shows a notice that it could not attach.
- **Drafts need checking.** The AI can still misread an email. Read every draft before you send it.

## Privacy

See the [privacy policy](https://mail-wise.vercel.app/privacy.html) ([source](email_frontend/public/privacy.html)).

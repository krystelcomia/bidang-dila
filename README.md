# BIDANG-DILA
> *Husay sa Pagsasalita, Lakas sa Pagpapahayag.*

A web-based Filipino (Tagalog) Voice Response and Speaking Assessment Platform featuring real-time `fil-PH` speech-to-text recognition, synchronized audio recording and streaming playback, student and admin portals, configurable rubric evaluation, notifications, and Excel/PDF reporting.

## Features
- **Authentication & Role-Based Access Control**: Student self-registration with instant dashboard login, email/username sign-in, Remember Me persistent sessions, password reset flow, and protected Admin access.
- **Student Portal**: Personalized welcome dashboard, 4 activity KPI cards, non-repeating random or Admin-assigned Tagalog questions, preparation countdown timer, live canvas waveform visualizer, real-time `fil-PH` Web Speech API transcription with honest browser fallback handling, `MediaRecorder` audio capture, pre-submission review & playback, response history, and profile management.
- **Admin Portal**: Real-time Recharts analytics, Student account management (search, edit, activate/deactivate, delete, manual question assignment), Question bank CRUD & publishing, Student Response Monitoring & Audio Playback Studio (with HTTP Range streaming), configurable evaluation criteria rubric, notifications, activity logs, and filtered `.xlsx` / `.pdf` report exports.

## Local Development

1. Configure environment variables in `.env` (see [.env.example](.env.example)):
   - `PORT` (default: `3000`)
   - `ADMIN_EMAIL` (default: `admin@bidangdila.edu.ph`)
   - `ADMIN_USERNAME` (default: `admin`)
   - `ADMIN_PASSWORD` (default: `Admin@BidangDila2026!`)
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run in development mode (Express API + Vite HMR on `http://localhost:3000`):
   ```bash
   npm run dev
   ```
4. Build and run in production mode:
   ```bash
   npm run build
   npm start
   ```
5. Run automated integration tests:
   ```bash
   npm test
   ```

## Deploying to Vercel
- `vercel.json` builds the Vite frontend to `dist/client` and routes `/api/*` requests to `api/index.ts`.
- **Database Persistence (Required for Production)**: Connect **Neon Postgres** via the Vercel Marketplace (`vercel integration add neon`), which provisions `DATABASE_URL`. Without `DATABASE_URL`, local SQLite runs only in `/tmp` on Vercel (ephemeral per container).
- **Audio Persistence**: Connect **Vercel Blob** (`vercel blob create-store bidang-dila-audio --access private`, setting `BLOB_READ_WRITE_TOKEN`), or omit Blob when `DATABASE_URL` is connected to store audio in PostgreSQL `BYTEA`.
- **Environment Variables on Vercel**: Set `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_FULL_NAME`, and `SESSION_SECRET` in Vercel Project Settings.
- Deploy via GitHub integration or CLI:
  ```bash
  npx vercel login
  npx vercel link
  npx vercel --prod
  ```

## Tagalog Speech Recognition Notes
- Real-time Filipino transcription uses the browser's `SpeechRecognition` / `webkitSpeechRecognition` API configured with `lang = 'fil-PH'`.
- Recommended browsers for live `fil-PH` speech-to-text: **Google Chrome** or **Microsoft Edge** over `http://localhost` or `https://`.
- On browsers where `SpeechRecognition` is unsupported or temporarily offline, Bidang-Dila clearly informs the student without faking transcription while continuing to record and save the actual voice audio.

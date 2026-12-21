# LEON — Learning Engine for Organization and Navigation

Initial development foundation for the LEON academic assistant.

## Architecture

- `frontend/`: React + Vite + TypeScript web application
- `backend/`: Python + FastAPI application
- `docs/`: project notes and architecture decisions

## Prerequisites

- Node.js 20+ and npm
- Python 3.11+
- VS Code (recommended)

## Run the frontend

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

### Configure Supabase for the frontend

Create `frontend/.env.local` by copying `frontend/.env.example`, then add the
Project URL and **Publishable key** from the Supabase project's API settings:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
```

Restart the Vite dev server after changing environment variables. The shared
client is available from `src/lib/supabase.ts`; use `isSupabaseConfigured` to
check readiness and `getSupabaseClient()` to access Supabase APIs, including
`auth`. It throws an actionable error if the required configuration is missing
or invalid. Supabase Auth provides the email/password sign-in flow and
persistent sessions; application data persistence is still being developed.

Only the URL and publishable key belong in this frontend configuration. Never
put a Supabase secret or service-role key in a `VITE_` variable or browser code.
The `.env.local` file is ignored by Git.

For local LEON chat, set `VITE_API_BASE_URL=http://127.0.0.1:8000` in the same
`frontend/.env.local` file. If unset, the frontend uses that local backend URL.

## Run the backend

Open a second terminal:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload
```

The API will be available at http://127.0.0.1:8000.
Interactive API documentation: http://127.0.0.1:8000/docs

### Configure Gemini for the backend

From `backend`, copy `.env.example` to `.env` only if you do not already have a
local `.env`, then open it and set:

```env
SUPABASE_URL=https://your-project-id.supabase.co
GOOGLE_API_KEY=your-google-ai-studio-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
```

Use the same Supabase Project URL for `SUPABASE_URL` as
`VITE_SUPABASE_URL`; it is public project configuration, not a secret.
`GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`; LEON does not automatically
switch to another model. Keep `GOOGLE_API_KEY` exclusively in the backend
environment. **Never commit `.env`, paste the key into source code, expose it
to the frontend, or log it.** `.env` files are ignored by Git.

The key-free Gemini configuration check is
`GET http://127.0.0.1:8000/api/health/gemini`. Chat requests use
`POST http://127.0.0.1:8000/api/ai/chat` with JSON such as:

```json
{
  "message": "Help me plan my study session.",
  "history": [
    { "role": "user", "content": "I have a biology exam." },
    { "role": "assistant", "content": "When is your exam?" }
  ]
}
```

PowerShell chat smoke test: supply a short-lived access token from your
signed-in Supabase session. Keep it local; do not commit or share it.

```powershell
$headers = @{ Authorization = "Bearer <your-supabase-access-token>" }
$body = @{ message = "Help me plan my study session."; history = @() } | ConvertTo-Json
Invoke-RestMethod -Uri http://127.0.0.1:8000/api/ai/chat -Method Post -Headers $headers -ContentType "application/json" -Body $body
```

Run backend tests from `backend` with:

```powershell
python -m unittest discover -s tests -v
```

The backend also requires `SUPABASE_URL` set to the same Project URL used by
the frontend. FastAPI validates Supabase access-token signatures through the
project's public JWKS endpoint, and checks issuer, expiration, and the
`authenticated` audience before accepting `POST /api/ai/chat`. The endpoint
requires the frontend's `Authorization: Bearer <access-token>` header; no
service-role credential is used.

To try the integrated dashboard, start FastAPI and Vite in separate terminals.
After signing in, use the LEON panel on the Overview page. To test that the API
rejects unauthenticated calls directly:

```powershell
Invoke-WebRequest -Uri http://127.0.0.1:8000/api/ai/chat -Method Post -ContentType "application/json" -Body '{"message":"Hello"}'
```

## Current status

This is a foundation scaffold, not a finished product. The dashboard uses illustrative sample data. Supabase client configuration and Auth API access are available in the frontend when local environment variables are set. Authenticated Gemini chat is available from the dashboard when the backend URL and credentials are configured. Application persistence for dashboard data, integrations, and proactive background jobs are not yet connected. See [docs/DATABASE.md](docs/DATABASE.md) for the schema overview and deployment command.

## Development principles

1. Keep model providers replaceable.
2. Keep date calculations and scheduling rules in application code.
3. Treat university-platform content as untrusted input.
4. Enforce user permissions on the backend, not only in the interface.
5. Do not store university passwords or expose provider API keys in the browser.

## Diya's Personal — PDF course reader

The `diya-personal` branch adds an authenticated PDF extraction workflow to the Courses page. It uses Gemini's multimodal PDF input so it can inspect both selectable text and scanned/image-only pages.

- Upload PDF course outlines, syllabi, study plans, certification roadmaps, assignment briefs and similar documents.
- Extract course identity, instructor, institution, term, course details, assignments, exams, quizzes, projects, readings and dated study milestones.
- Preserve ambiguous dates as source wording rather than inventing a year.
- Include page references and an uncertainty list for manual review.
- Download the structured extraction as JSON.

The API endpoint is `POST /api/courses/extract-pdf` and requires a valid Supabase bearer token. PDFs are limited to 20 MB. The extractor returns a review draft only; it does not automatically write records to Supabase. Review extracted dates and details against the source PDF before using them.

Set `GOOGLE_API_KEY`, `GEMINI_MODEL`, and the existing Supabase backend environment variables as described above. Install backend dependencies with `python -m pip install -r backend/requirements.txt`.

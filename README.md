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

### Configure AI providers for the backend

From `backend`, copy `.env.example` to `.env` only if you do not already have a
local `.env`, then configure the provider you want LEON to use. Gemini remains
the default:

```env
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
AI_PROVIDER=gemini
GEMINI_MODEL=gemini-3.5-flash-lite
GOOGLE_API_KEY=your-google-ai-studio-api-key

# Optional second provider for failover:
AI_FALLBACK_PROVIDER=openai
OPENAI_MODEL=gpt-4.1-mini
OPENAI_API_KEY=your-openai-api-key
```

Use the same Supabase Project URL for `SUPABASE_URL` as
`VITE_SUPABASE_URL`; it is public project configuration, not a secret.
`AI_PROVIDER` selects `gemini` or `openai` and defaults to `gemini`.
Set `AI_FALLBACK_PROVIDER` to the other provider to enable failover after
quota, temporary service, timeout, or malformed-response errors. The fallback
is initialized only when needed. If the primary provider cannot initialize,
LEON attempts the configured fallback immediately. Both provider keys must
remain exclusively in the backend environment. **Never commit `.env`, paste
keys into source code, expose them to the frontend, or log them.** `.env`
files are ignored by Git.

The key-free provider configuration check is
`GET http://127.0.0.1:8000/api/health/ai`. The legacy Gemini-only check remains
available at `GET http://127.0.0.1:8000/api/health/gemini`. Chat requests use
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

The backend requires `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (the same public URL and publishable key used by the frontend). For every chat request, LEON uses the signed-in user's bearer token to read that user's courses, tasks, assignments, and calendar events through Supabase REST. Row Level Security remains authoritative; no service-role credential is used. The backend also accepts `SUPABASE_ANON_KEY` as a compatibility alternative for older project configurations. Never use a service-role key for this setting. LEON currently retrieves up to 30 records per academic table for each chat request. Chat-based record changes are not enabled yet.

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

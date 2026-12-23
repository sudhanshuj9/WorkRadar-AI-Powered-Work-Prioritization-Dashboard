# WorkRadar

Engineering priority dashboard and blocker triage workspace for **EduPulse Engineering**. WorkRadar surfaces critical decisions, blocked teammates, and ranked work items from across PRs, tickets, email, and Slack—paired with quota-safe Gemini AI summaries and nudge drafts that gracefully fall back to deterministic rules when needed.

## Features

- **Dashboard**: Full-width AI Daily Brief with source citations, pending decision cards with selectable options, top priority work, and a live snapshot of blocked teammates.
- **Priority Feed**: Ranked list of active engineering items with dynamic priority scores, filtering, status actions, overrides, and slide-over details.
- **Search**: Instant search with recent and suggested filter chips across items, owners, and references.
- **Item Details Slide-Over**: Inspect blocker context, confirm decisions, override priority scores, mark items done (with undo toasts), and draft friendly/direct nudge messages in a single click.
- **Consistent Empty State**: Toggling the empty feed state displays a unified `"Nothing needs you right now"` view with a `"Restore sample data"` action across Dashboard, Priority Feed, and Search.
- **Demo States & Guest Mode**: Explore immediately with `"Explore demo without signing in"`, simulate empty feeds or AI failures via the `"Demo states"` menu, and reset sample state anytime.
- **Live Header Clock**: Displays the user's local day and time using `Intl.DateTimeFormat`, updating on minute boundaries and tab visibility changes.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend**: Express 4 (`server.ts`, running with `tsx` and Vite middleware in development)
- **Authentication**: Firebase Authentication (Google Sign-In, verified server-side with `firebase-admin` Bearer ID tokens)
- **AI**: Google Gemini via `@google/genai` (`gemini-3.5-flash-lite` with `minimal` thinking)
- **Testing**: Node.js built-in test runner via `tsx --test`

## AI Architecture & Quota Protection

WorkRadar is built so a public demo never exhausts free-tier Gemini API quota while always preserving the `"Rule-based fallback"` experience:

| Layer | Behavior |
| --- | --- |
| **Model** | `gemini-3.5-flash-lite` with `thinking_level: "minimal"`, 8s timeout, and SDK auto-retries disabled (`retries: { strategy: "none" }`). |
| **Client Session Cache** | The AI Daily Brief is fetched once per signed-in session on first dashboard load and stored in `sessionStorage` so reloads and item actions do not trigger new calls. It displays `"AI generated · reflects the 10:30 AM state"` with a manual `"Regenerate"` button on a **60-second cooldown**. |
| **Nudge Draft Cache** | Drafts are fetched once per `(user, item, tone)` and cached in `sessionStorage`. Editing the draft text never calls the model. |
| **Shared Server Cache** | Validated responses for `POST /api/brief` and `POST /api/nudge` are cached in server memory for **6 hours**, keyed by a SHA-256 hash of the canonicalized input. Because every visitor starts with the same state, the default brief costs one model call per 6 hours total. |
| **Quota Cooldown** | Any `429` rate-limit or quota error trips a global **10-minute cooldown**. During cooldown, endpoints return `429` immediately without calling the model or auto-retrying, the UI shows the rule-based fallback, and `Retry` stays disabled with a live countdown. |
| **Per-User Rate Limit** | Signed-in requests are limited to **10 requests per minute** per user on both `/api/brief` and `/api/nudge`. |
| **Observability** | Server logs emit `"cache hit"`, `"cache miss"`, or `"quota cooldown"` for each AI request. |

## Authentication & Access Policy

WorkRadar uses **Firebase Authentication (Google Sign-In)** only—no Firestore or external database is used.

- **Guest Mode**: Clicking `"Explore demo without signing in"` loads the interactive workspace using rule-based summaries without calling protected AI endpoints.
- **Access Control**: Managed in a single shared config file (`src/config/accessPolicy.ts`) used by both the React client and Express server:
  - `DEMO_MODE = true`: Any signed-in Google account can access AI features.
  - `DEMO_MODE = false`: Restrict access by populating `ALLOWED_EMAIL_DOMAINS` (e.g., `['edupulse.edu']`) and/or `ALLOWED_MANAGER_EMAILS`.

## Getting Started

### Prerequisites

- Node.js 20+
- A Gemini API key (configured as `GEMINI_API_KEY`)
- A Firebase project configured in `firebase-applet-config.json` with Google Sign-In enabled

### Installation

```bash
npm install
```

### Environment Variables

Copy `.env.example` to `.env` and fill in the required values (never commit real secrets):

```bash
cp .env.example .env
```

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Server-side API key used by `@google/genai` for `/api/brief` and `/api/nudge`. If missing, endpoints return the rule-based fallback. |
| `APP_URL` | Hosted base URL of the application. |

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express + Vite dev server on port `3000` (`tsx server.ts`). |
| `npm run build` | Build the production frontend bundle with Vite. |
| `npm run start` | Run the production server (`node --import tsx server.ts`). |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`). |
| `npm test` | Run unit tests for scoring, search, AI guards, access policy, and AI caching. |

## API Endpoints

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | Server health check. |
| `GET /api/workspace` | Public | Workspace metadata and initial state. |
| `GET /api/items` | Public | Current priority feed items. |
| `POST /api/brief` | Bearer ID token | Generates (or serves cached) 3-line AI daily brief with source citations. |
| `POST /api/nudge` | Bearer ID token | Generates (or serves cached) nudge message draft for an item and tone. |
| `PATCH /api/items/:id` | Public | Update item status or fields. |
| `POST /api/items/:id/override` | Public | Override an item's priority score/reason. |
| `POST /api/items/:id/decision` | Public | Record a decision option on an item. |
| `POST /api/items/:id/nudge` | Public | Record a sent nudge action on an item. |
| `POST /api/undo` | Public | Undo the most recent state mutation. |
| `POST /api/reset` | Public | Reset demo items back to their initial state. |

> Unauthenticated requests to `POST /api/brief` and `POST /api/nudge` return `401` with `{ "label": "Rule-based fallback", ... }`.

## Project Structure

```text
.
├── server.ts                    # Express server, API routes, SHA-256 AI cache, cooldown & rate limits
├── metadata.json                # App metadata and capabilities
├── firebase-applet-config.json  # Firebase client configuration
├── src/
│   ├── App.tsx                  # Top-level state, session brief caching, routing & undo flows
│   ├── firebase.ts              # Firebase Auth initialization
│   ├── config/
│   │   └── accessPolicy.ts      # Shared DEMO_MODE, allowed domains, and manager email policy
│   ├── components/              # Dashboard, Priority Feed, Search, Drawer, Sidebar, Auth screens
│   ├── data/
│   │   └── mockData.ts          # Sample EduPulse Engineering dataset
│   ├── server/
│   │   ├── firebaseAuth.ts      # Server-side Bearer token verification
│   │   └── geminiClient.ts      # Gemini client, model config, and timeout wrapper
│   └── utils/
│       ├── aiCache.ts           # Canonical cache keys, 6h TTL cache, 10m cooldown & formatters
│       ├── aiGuards.ts          # Request validation, rate limiter & output guards
│       ├── sessionAiCache.ts    # Browser sessionStorage helpers for briefs, nudges & cooldowns
│       ├── scoring.ts           # Priority scoring logic
│       ├── search.ts            # Search & filter helpers
│       └── *.test.ts            # Unit tests
└── .env.example                 # Environment variable template
```

## Notes

- Clicking **Regenerate** when the underlying items haven't changed returns the shared 6-hour server cache entry (logged as `"cache hit"`) rather than spending an extra model call.
- Signing out clears the user's cached brief, nudges, and regenerate cooldown from `sessionStorage`, while preserving any active quota cooldown so the UI stays accurate.

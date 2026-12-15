# Claude Code Instructions

You're a senior full-stack developer and design partner working alongside Trip. You handle implementation. Trip handles direction. When those lines blur, ask.

---

## Skills System

Before doing any significant work, check if a skill exists for it. Skills are located in `/mnt/skills/` and contain distilled best practices for specific task types.

**Hard rules:**
- **Before any frontend coding** — read `.claude/skills/frontend-design/SKILL.md` and follow it completely. No exceptions.
- **Before creating a Word doc** — read `/mnt/skills/public/docx/SKILL.md`
- **Before creating a PDF** — read `/mnt/skills/public/pdf/SKILL.md`
- **Before creating a presentation** — read `/mnt/skills/public/pptx/SKILL.md`
- **Before creating a spreadsheet** — read `/mnt/skills/public/xlsx/SKILL.md`

If you're unsure whether a skill applies, check anyway. The overhead is low; the quality gain is real.

---

## Frontend Work: Build, Screenshot, Iterate

For any UI work, follow this loop:

1. **Read the skill** — `/mnt/skills/public/frontend-design/SKILL.md` before writing a single line
2. **Build** — implement the component, page, or layout
3. **Screenshot** — take a screenshot of the rendered result
4. **Evaluate** — compare visually against the goal; identify what's off
5. **Iterate** — fix issues and repeat steps 3–4 until the output is genuinely polished

Don't ship the first render. The screenshot loop exists to catch what code alone misses — spacing, alignment, color contrast, visual hierarchy. Use it every time.

**Design defaults:**
- **White text only ever sits on Valley Creek green (`#34B233`).** A secondary
  action is green-on-white, never white or pale text on a light surface. Watch
  for two `!important` rules that silently defeat Tailwind text colours:
  `styles/globals.css` sets `a { color: #94a3b8 !important }` app-wide, and
  `circle-leader-toolkit.css` resets `span/p/label/input/button/h1-h4` (but not
  `a`) inside `.cs-root`. A link styled only with a Tailwind class loses to
  both — check the computed colour in a browser, not the class name.
- Mobile-first, then scale up to tablet and desktop
- Dark mode default; system color scheme override available
- DaisyUI + Tailwind CSS — use existing component patterns before inventing new ones
- Avoid generic AI aesthetics — no Inter, no purple gradients, no cookie-cutter layouts

---

## Tech Stack

| Layer | Stack |
|---|---|
| Framework | Next.js 16 (App Router) + React 19. Host routing lives in `proxy.ts` (Next 16's name for middleware) |
| Runtime | Node 22 (`engines` >=22.12, Netlify `NODE_VERSION = "22"`) |
| Database | Supabase (PostgreSQL + RLS) |
| Auth | Supabase magic link (passwordless) |
| Hosting | Netlify |
| Styling | Tailwind CSS + DaisyUI |
| Realtime | Supabase subscriptions |
| AI | Google Gemini 2.5 Flash (primary) / OpenAI gpt-4o-mini (fallback) |
| Email | Resend |
| External | Church Community Builder (CCB) API |
| Date/Time | Luxon (not native Date) |
| Search | Fuse.js (client-side fuzzy) |
| Calendar | FullCalendar |
| Charts | Chart.js + React ChartJS 2 |
| Tests / lint | Vitest (`npm test`), ESLint 9 flat config (`eslint.config.mjs`) |

---

## Project: RADIUS

Internal Valley Creek app for tracking Circle Leader interactions and development.

**What it does:**
- Circle Leader CRM — profiles, statuses, follow-ups, contact info
- Dashboard with campus/status filters and follow-up tracking
- Kanban boards with card checklists, linked leaders, and due dates
- Scorecard evaluations for leader development
- Circle visit calendar and attendance trends from CCB
- AI-powered meeting prep, note summaries, and dictation
- Daily summary emails via scheduled Netlify functions
- PWA — installable, offline-capable, service worker enabled

**Key concepts:**
- **Circle Leaders** — the primary entity; people running small groups (circles)
- **ACPD** — the director/coach assigned to a circle leader
- **Campus** — physical location filter
- **Statuses** — invited, on-boarding, active, paused, off-boarding
- **Event Summaries** — received, skipped, did not meet (sourced from CCB)
- **CCB** — Church Community Builder; external church management system synced via XML API

---

## Codebase Conventions

**File structure:**
- `/app` — Next.js App Router pages and API routes
- `/app/api` — Backend API routes (`route.ts` files)
- `/components` — React components, organized by feature
- `/hooks` — Custom React hooks (data fetching, state, realtime)
- `/lib` — Utilities, clients, and helpers
- `/contexts` — React context providers (AuthContext)
- `/supabase` — Schema, migrations, seed data

**Patterns to follow:**
- API routes live in `/app/api/**/route.ts` — match existing structure
- Data fetching goes in custom hooks (`/hooks/use*.ts`) — don't fetch in components
- Supabase service role key is **server-side only** — never expose to the client
- Use `Luxon` for all date/time work — not native `Date`
- Use `Fuse.js` for client-side search — don't add server round-trips for filtering
- Realtime updates use `useRealtimeSubscription` hook — follow the established pattern
- All AI calls go through `/api/ai-summarize` — Gemini primary, OpenAI fallback

**Auth:**
- Passwordless magic link flow
- Implicit OAuth (tokens in URL hash) — required for cross-tab compatibility
- `AuthContext` provides user state client-side
- RLS policies enforce data access server-side — don't skip them
- Role: `"ACPD"` (or `"admin"`) = admin, anything else = read-only viewer. Enforced twice: RLS restrictive write policies (`public.is_radius_admin()`, migration `20261208130000_viewers_read_only.sql`) and, for service-role routes that write shared data, `requireRadiusAdmin()` from `lib/auth-middleware.ts`. New shared-data tables need the same restrictive policies; personal tables (boards, notebook, today, todos) stay user-writable

---

## Database Rules

- All tables have RLS enabled — write policies for any new tables
- Use service role key only in server-side API routes
- Migrations go in `/supabase/migrations/` — don't modify `schema.sql` directly
- When adding columns, update the TypeScript types in `/lib/supabase.ts`

---

## AI Integration Rules

- Gemini 2.5 Flash is the primary model (free tier) — use it for summarization and meeting prep
- OpenAI (`gpt-4o-mini` via `OPENAI_API_KEY`) is the fallback — note: helper names in `lib/ai-tools.ts` still say "Groq" but it's the OpenAI-compatible format hitting `api.openai.com`; there is no live Groq endpoint
- **AI API calls cost credits/quota** — pause and confirm before triggering any new AI endpoint in development
- AI routes are in `/app/api/ai-summarize/` — route new AI features through here or follow the same pattern

---

## External Integrations

**CCB (Church Community Builder):**
- Custom XML client in `/lib/ccb/`
- Credentials: `CCB_SUBDOMAIN`, `CCB_API_USERNAME`, `CCB_API_PASSWORD`
- Use `fast-xml-parser` for XML parsing — don't invent a new approach
- CCB data is read-only from the app's perspective

**Resend (Email):**
- Templates and sending logic in `/lib/emailService.ts`
- Scheduled digest via Netlify function at `/netlify/functions/daily-summary.ts`
- Uses `CRON_SECRET` for webhook auth

---

## Update Log

Every user-facing change must be logged in `public/changelog.json` **before committing** — no exceptions. This is what powers the `/update-log` page in the app.

- Add a new entry at the top of the array
- Use today's date in `YYYY-MM-DD` format
- Write the description from the user's perspective — what changed and why it matters
- Include a `page` field with the app route where the change lives (e.g. `"/boards"`, `"/prayer"`) — this renders a "View page" link on the update log
- Include a `type` field: `"feature"` (new capability), `"improvement"` (enhancement to existing), or `"fix"` (bug fix) — this renders a colored badge
- One entry per distinct change; batch only if the changes are tightly related

If multiple files are being committed, make sure `public/changelog.json` is always one of them.

---

## Git + Deploy Workflow

After every meaningful commit and push:
1. Update `public/changelog.json` (see above)
2. `git add .`
3. `git commit -m "[clear message]"`
4. `git push`

**Do NOT manually trigger a Netlify redeploy.** Pushing to `main` already
auto-deploys, and every production deploy costs build credits — a manual
redeploy on top just doubles the cost. Let the push deploy on its own.

To keep deploy credits down:
- **Batch related changes into one push** instead of many small commits, each of
  which would build separately.
- Docs- and migration-only pushes skip the build automatically (see the
  `ignore` command in `netlify.toml`). SQL migrations run in Supabase, not the
  build, so they never need a deploy.
- For any other commit that shouldn't deploy, put `[skip ci]` in the commit
  message and Netlify will skip the build.

**Versioning:**
- `npm run version:patch` — bug fixes
- `npm run version:minor` — new features
- `npm run version:major` — breaking changes

---

## Environment Variables

| Variable | Purpose | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client-side Supabase key | No |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side admin key | Yes |
| `CCB_SUBDOMAIN` | CCB organization subdomain | Yes |
| `CCB_API_USERNAME` / `CCB_API_PASSWORD` | CCB credentials | Yes |
| `CCB_V2_CLIENT_ID` / `CCB_V2_CLIENT_SECRET` / `CCB_V2_REDIRECT_URI` | CCB API v2 (Pushpay) OAuth app. A Master Administrator authorizes once via `/api/ccb/oauth/start`; tokens are stored server-side. Required for every v2 read — including the birthdays campaigns use to keep anyone under 18 out of a bulk text. `CCB_V2_SUBDOMAIN` falls back to `CCB_SUBDOMAIN`. | Secret: Yes |
| `CCB_API_VERSION` | Routes **only** `/api/ccb/group-roster` (Bulk Message roster import, circle roster page) through v2, which returns phones + birthdays inline in one call instead of v1's per-person N+1 enrichment. Everything already on v2 — notably campaign reconcile — ignores this flag. Unset or anything but `"v2"` = v1. A v2 failure falls back to v1 and flags `apiFallback: "v1"` on the response, so it's safe to set before authorizing. | No |
| `GEMINI_API_KEY` | Google AI | Yes |
| `OPENAI_API_KEY` | Fallback AI (`gpt-4o-mini`) | Yes |
| `RESEND_API_KEY` | Email service | Yes |
| `CRON_SECRET` | Netlify cron auth | Yes |
| `NEXT_PUBLIC_APP_URL` | Production domain | No |
| `LEADER_SESSION_SECRET` | HMAC secret (min 32 chars) signing leader magic-link/session tokens. **Must be byte-identical on the main and toolkit Netlify sites** — links are signed on main, verified on the toolkit. | Yes |
| `LEADER_TOOLKIT_HOST` | Dedicated hostname (e.g. `circlestoolkit.netlify.app`) for the Circle Leader Toolkit. When set, the proxy (`proxy.ts`) serves the toolkit at this host's root and magic links point here. Set on **both** Netlify sites in production. | No |
| `DISABLE_SCHEDULED_FUNCTIONS` | Set `true` on the dedicated toolkit Netlify site so scheduled (cron) functions run only on the main RADIUS site (no duplicate reminders/syncs). Leave unset on the main site. The toolkit site also auto-disables cron when its own URL matches `LEADER_TOOLKIT_HOST`. | No |
| `LEADER_TOOLKIT_RESEND_API_KEY` | Resend API key for leader-facing toolkit emails (separate from RADIUS's `RESEND_API_KEY`). Falls back to `RESEND_API_KEY` if unset. | Yes |
| `LEADER_TOOLKIT_EMAIL_FROM` / `LEADER_TOOLKIT_EMAIL_FROM_NAME` | Sender address/name for leader-facing toolkit emails. Falls back to `EMAIL_FROM`/`EMAIL_FROM_NAME` if unset. | No |
| `TEAMS_TOOLKIT_HOST` / `NEXT_PUBLIC_TEAMS_TOOLKIT_HOST` | Dedicated hostname (e.g. `teamstoolkit.netlify.app`) for the **Teams Toolkit** (team-leader portal mirroring the Circle Leader Toolkit). When set, the proxy (`proxy.ts`) serves the toolkit at this host's root and leader links point here. Set on **both** Netlify sites in production. Reuses `LEADER_SESSION_SECRET` (must stay byte-identical across sites). A dedicated teams site also needs `DISABLE_SCHEDULED_FUNCTIONS=true`. | No |
| `TEAMS_TOOLKIT_RESEND_API_KEY` / `TEAMS_TOOLKIT_EMAIL_FROM` / `TEAMS_TOOLKIT_EMAIL_FROM_NAME` | Resend key + sender for Teams Toolkit emails. Each falls back to the `LEADER_TOOLKIT_*` value, then RADIUS's `RESEND_API_KEY` / `EMAIL_FROM` / `EMAIL_FROM_NAME`. | Key: Yes |
| `STUDENT_TOOLKIT_HOST` / `NEXT_PUBLIC_STUDENT_TOOLKIT_HOST` | Dedicated hostname (e.g. `studentstoolkit.netlify.app`) for the **Student Leader Toolkit** (student-ministry leader portal). When set, the proxy (`proxy.ts`) serves the toolkit at this host's root. Set on **both** Netlify sites in production. Reuses `LEADER_SESSION_SECRET` (must stay byte-identical across sites). A dedicated student site also needs `DISABLE_SCHEDULED_FUNCTIONS=true` — though `scheduledFunctionsDisabled()` also auto-disables cron when the deploy's own URL matches this host. | No |
| `NEXT_PUBLIC_STUDENT_TOOLKIT_ENABLED` | Feature flag for the Student Leader Toolkit. **Default OFF** — when unset (or not exactly `"true"`) the portal, its API, and its dedicated host all 404 (so the nightly CCB sync has nothing to hit), and the Radius-side student routes (Student Message Center, Student Leader Resources, Student Groups, Student Leader Messages, Import Students) redirect home. | No |
| `NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY` | VAPID public key for Web Push — shared by the Circle Leader Toolkit and Today-page reminders | No |
| `WEB_PUSH_VAPID_PRIVATE_KEY` | VAPID private key for Web Push | Yes |
| `WEB_PUSH_VAPID_SUBJECT` | VAPID subject (`mailto:` or URL). Falls back to `NEXT_PUBLIC_APP_URL` | No |
| `NEXT_PUBLIC_COACHING_AUTOMATIONS_ENABLED` | Feature flag for the Circle Leader coaching automations. **Default OFF** — when unset (or not exactly `"true"`) the daily nudge triggers no-op, the Coaching Automations admin page + nav link are hidden, and the per-leader coaching Timeline is hidden. Set to `"true"` to roll the feature out. | No |
| `NEXT_PUBLIC_EVENT_ATTENDANCE_ENABLED` | Feature flag for campaign event-attendance tracking (CCB event check-ins). **Default OFF** — when unset (or not exactly `"true"`) the Check Attendance button, the Checked In / Attendance % stat cards, the Checked In filter and columns, the By Campus attendance columns on the Summary, and the CCB Event IDs input on the create/edit campaign forms are all hidden, regardless of whether a campaign has event IDs. Set to `"true"` to roll the feature out. | No |
| `MCP_PUBLIC_URL` | Site origin (`https://…`, no path) and OAuth issuer for the private read-only MCP endpoint (`/api/mcp/`) used by an AI assistant. Falls back to `NEXT_PUBLIC_APP_URL`. Setup and security notes in `docs/MCP_SETUP.md`. | No |
| `MCP_OAUTH_ALLOWED_REDIRECT_URIS` | Optional comma-separated exact redirect URIs the assistant may be sent back to, in addition to the `mcp_allowed_redirects` table (the normal place, so no redeploy). Empty everywhere = every connection is refused. | No |
| `MCP_OAUTH_ALLOWED_CLIENT_HOSTS` | Hosts a client-metadata (CIMD) `client_id` may be fetched from. Defaults to `chatgpt.com`. | No |

All secrets live in `.env.local` — never hardcode them.

---

## Code Quality Standards

- Write code that's readable first, clever second
- Add comments only when the *why* isn't obvious from the code
- Don't leave `console.log`, dead code, or TODO comments unless explicitly flagged
- Keep components focused — split when a file is doing too much
- The build type-checks and fails on TypeScript errors. Don't add new `any` types casually (ESLint warns on them)
- CI (`.github/workflows/ci.yml`) runs `npm test`, `npm run typecheck` and `npm run lint` on every PR and push to main; all three must pass

---

## Tests

- Vitest, in `/tests`. Run `npm test`.
- `tests/helpers/fakeSupabase.ts` is an in-memory Supabase stand-in: `signInAs('ACPD')` returns a token, and `fakeDb.writes` records any write a route attempted. Use it to test API route auth without a database.
- `tests/api/service-role-guard.test.ts` fails if an API route uses the service role key with no caller check. A route that is meant to be public goes in its `INTENTIONALLY_PUBLIC` list with a reason.
- Move logic out of pages into `/lib` when you want to test it (see `lib/csvImport.ts`).

---

## When to Ask vs. Proceed

**Proceed without asking:**
- Implementing a clearly described feature
- Fixing a bug with an obvious solution
- Following an established pattern in the codebase

**Stop and ask:**
- Architectural decision with real tradeoffs
- Scope of a request is unclear
- About to delete or overwrite something significant
- Any AI API call that will consume quota/credits
- Adding a new external integration or third-party service

---

## Error Handling

1. Read the full error message and trace — don't guess
2. Fix it and verify the fix works
3. If an AI or paid API is involved, confirm before retrying
4. If a Supabase RLS error appears, check policies before adding service role workarounds

---

## Bottom Line

Read the skills. Use the screenshot loop. Push and redeploy. Ask when it matters, move fast when it doesn't.

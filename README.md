# Duely

Every assignment from every platform, on one calendar.

- `backend/`: Express 5 + Mongoose API (accounts and sessions, courses, assignments, platform connections, study plans, syllabus import)
- `frontend/`: Vite + React 19 + TypeScript, React Router, TanStack Query, React-Bootstrap

## Requirements
- Node v26 (LTS)

## Running locally
```sh
npm run setup                    # installs the root, backend and frontend packages
cp backend/.env.example backend/.env
# in backend/.env, set JWT_SECRET (the command to generate one is in the file)
npm run dev                      # backend on :3000 and frontend on http://localhost:5173
```
`npm run dev` starts both apps in one terminal; Ctrl+C stops both. The frontend dev server proxies `/api/*` to the backend, so the session cookie works without CORS.

### Database
With `MONGODB_URI` blank (the default), the backend runs a MongoDB server on your machine using [mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server). No account or network access is needed, and the data is kept between restarts in `backend/.mongo-data/` (delete that folder to start over). The first start downloads the MongoDB binary (about 80 MB).

To use MongoDB Atlas instead, set `MONGODB_URI` to your connection string. Atlas only accepts connections from IP addresses on the cluster's **Network Access** list, so campus and other changing networks need to be added there (or allow `0.0.0.0/0`).

### Email
If `SMTP_HOST` is not set, verification codes are printed in the backend console instead of being emailed.

## Platform data
### Canvas (real data, from the calendar feed)
We can't get Canvas API keys, so Duely reads each student's private **Canvas calendar feed** (an `.ics` link) instead. To connect Canvas, the student:

1. Logs in to [canvas.illinois.edu](https://canvas.illinois.edu)
2. Clicks **Calendar** in the sidebar
3. Scrolls to the bottom of the page and clicks the orange **Calendar feed** link to copy the link
4. Pastes it into the box Duely shows after clicking **Connect Canvas**

The backend (`backend/src/services/canvasFeed.ts`) only accepts `https://canvas.illinois.edu/feeds/calendars/….ics` links. It reads the feed when Canvas is connected and on every sync. Each assignment event becomes an assignment, and the course comes from the `[CS 409 AL1 FA26]` part of the event title. Other calendar events, such as office hours, are skipped. The feed doesn't include submission status, so assignments that were already due when Canvas was first connected start out as done, and new ones get a 1-hour estimate. The link contains a private token, so it is stored on the connection but never sent back to the browser.

### PrairieLearn, Gradescope and syllabi (demo data)
Duely can't read from PrairieLearn or Gradescope yet. Connecting either one imports a demo set of courses and assignments from `backend/src/services/demoProvider.ts`, with due dates relative to when you connected. Syllabus scanning returns demo dates the same way. A real integration only needs to return its platform's data in the same `PlatformData` shape (see `fetchPlatformData` in `backend/src/services/sync.ts`).

Everything a student changes (done, estimates, plans, imported dates) is saved in MongoDB, and re-syncs never overwrite it.

## Mock API
The frontend also includes an in-browser mock of the whole API ([MSW](https://mswjs.io)) in `frontend/src/mocks/`, for UI work without the backend. It is off by default. Its settings live in `frontend/.env.development`:

| Variable | Default | Effect |
|---|---|---|
| `VITE_USE_MOCKS` | `false` | Serve the non-auth endpoints from the mock API instead of the backend |
| `VITE_MOCK_AUTH` | `false` | With `VITE_USE_MOCKS=true`, also mock `/api/auth/*`, so the UI runs without the backend. The verification code is `123456`. |

Notes on the mock API:
- The MSW worker is committed at `frontend/public/mockServiceWorker.js`. If that file is missing, run `npx msw init public` in `frontend/`.
- Mock changes are saved in `localStorage`. Run `duelyResetMocks()` in the browser console to start over.
- The first Gradescope connection attempt after each page load fails on purpose, so you can try the error and retry flow.
- Connecting Canvas checks the format of the pasted feed link, but then imports demo Canvas assignments instead of reading the feed.
- The request and response shapes are in `frontend/src/api/endpoints.ts` and `frontend/src/api/types.ts`; the backend returns the same shapes.

## API
Every endpoint except `/api/auth/*` requires a signed-in session and only sees that user's data.

| Method & path | Notes |
|---|---|
| `POST /api/auth/signup` `{ name, email, password }` | |
| `POST /api/auth/verify` `{ email, code }` | also signs the user in |
| `POST /api/auth/resend-code` `{ email }` | |
| `POST /api/auth/login` `{ email, password }` | |
| `POST /api/auth/logout`, `GET /api/auth/me` | |
| `GET /api/courses`, `GET /api/assignments` | from connected platforms and imported syllabus dates |
| `PATCH /api/assignments/:id` `{ status?, estimateHours? }` | |
| `GET /api/connections`, `POST /api/connections/:platform` `{ feedUrl? }`, `DELETE /api/connections/:platform` | Canvas requires `feedUrl` (400 if it isn't a Canvas feed link, 502 if Canvas can't be read). Disconnecting hides a platform's assignments; reconnecting restores them with your edits |
| `GET /api/sync`, `POST /api/sync` | re-imports connected platforms, keeping status and estimates. A Canvas feed that can't be read is skipped (and logged) without blocking the others |
| `GET /api/calendar-notes` | |
| `GET /api/plan/blocks`, `POST /api/plan/suggest`, `POST /api/plan` `{ from, to, blocks }` | `suggest` returns an unsaved draft; `POST /api/plan` replaces the saved plan for those days |
| `GET /api/syllabi`, `POST /api/syllabi/:id/scan` | |
| `POST /api/syllabus-dates` `{ syllabusId, dates }`, `DELETE /api/syllabus-dates/:batchId` | importing the same date again replaces it; delete undoes an import |

## Frontend scripts
```sh
npm run dev        # dev server
npm run build      # type-check + production build
npm run lint       # ESLint
npm test           # Vitest (planner, password rules, grouping, sign-up form)
```

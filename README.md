# Duely

Every Canvas, Coursera, PrairieLearn and Gradescope due date, on one calendar, with a study plan.

- `backend/`: Express 5 + Mongoose API (accounts and sessions, courses, assignments, calendar feeds, PrairieLearn/Gradescope imports, study plans)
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

If your database still has data from the old demo imports (fake PrairieLearn or Gradescope assignments, syllabus dates), remove it with `cd backend && npm run cleanup:demo`. It keeps accounts, Canvas data and real PrairieLearn/Gradescope imports, and is safe to run more than once.

### Email
If `SMTP_HOST` is unset, signup verification codes are printed in the backend console. Password recovery requires a working SMTP transport configured with the existing email settings. Duely sends both the reset code and the password-change notice by email.

### Password recovery

From the login page, choose **Forgot password?** and enter your account email. A verified account receives a six-digit code that expires in 10 minutes. You can request a new code after 60 seconds. Enter the code and confirm your new password. A successful reset signs out existing sessions and returns you to login.

### Authentication rate limits behind a proxy

Login allows up to 30 failed or in-flight requests per client IP in a one-minute window. A successful login releases its slot. Login and recovery limits run in each backend process and return `429` with `Retry-After` when exceeded. If deploying behind a reverse proxy, configure Express `trust proxy` for the addresses or subnets of the proxies you control and ensure the last trusted proxy replaces incoming `X-Forwarded-*` headers. Otherwise, Express rates all users coming through the same proxy as one client.

## Where the data comes from
Duely combines Canvas, Coursera, PrairieLearn and Gradescope. Calendar feed platforms are read by the backend; the remaining sites are imported from the student's browser:

| Platform | How | Stays up to date |
|---|---|---|
| Canvas | the student's private calendar feed (`.ics`), read by the backend | yes, on every sync |
| Coursera | the student's private learner-calendar link, read by the backend | yes, on every sync |
| PrairieLearn, Gradescope | the student's own browser reads the site while signed in and sends the result to Duely (see below) | when the student imports again |

### Canvas calendar feed
We can't get Canvas API keys, so Duely reads each student's private **Canvas calendar feed** (an `.ics` link) instead. To connect Canvas, the student:

1. Logs in to [canvas.illinois.edu](https://canvas.illinois.edu)
2. Clicks **Calendar** in the sidebar
3. Scrolls to the bottom of the page and clicks the orange **Calendar feed** link to copy the link
4. Pastes it into the box Duely shows after clicking **Connect Canvas**

The backend (`backend/src/services/canvasFeed.ts`) only accepts `https://canvas.illinois.edu/feeds/calendars/….ics` links. It reads the feed when Canvas is connected and on every sync. Each assignment event becomes an assignment, and the course comes from the `[CS 409 AL1 FA26]` part of the event title. Other calendar events, such as office hours, are skipped. The feed doesn't include submission status, so assignments that were already due when Canvas was first connected start out as done, and new ones get a 1-hour estimate. The link contains a private token, so it is stored on the connection but never sent back to the browser.

Everything a student changes (done, estimates, plans) is saved in MongoDB, and re-syncs never overwrite it.

### Coursera calendar
Follow the [Coursera calendar instructions](https://www.coursera.support/s/article/learner-000001381?language=en_US) and paste the link Coursera provides into Duely. It may be an `http://www.coursera.org/api/rest/v1/learnercalendars/...` URL rather than a downloadable `.ics` file; Duely upgrades this specific legacy endpoint to HTTPS before fetching it. The private link is stored on the connection and never returned to the browser. Calendar events become assignments and refresh on sync.

### PrairieLearn and Gradescope (browser import)
Neither site has a feed or an API we can use, and a page on our domain can't read their pages (same-origin policy, and their cookies aren't ours). So the read happens inside the student's own browser, where the signed-in session already exists:

1. On **Connections**, the student clicks **Import from Gradescope** (or PrairieLearn). Duely opens the site in a new tab with `window.open`, keeping the link back to Duely.
2. The student signs in as usual. The **Duely import script** (`frontend/public/duely-import.user.js`, installed as a Tampermonkey/Violentmonkey userscript or copied as a bookmarklet from the same dialog) adds a **Send to Duely** button to the site.
3. Clicking it reads the course pages with the student's own session (`fetch` with same-origin cookies, then parsing the HTML) and asks the opener for its address. Duely answers the data-free `duely:hello` with `duely:origin`, so the script learns Duely's exact origin from the browser (`event.origin`). After a confirmation, it posts `{ type: 'duely:import', platform, courses, items }` to that origin only.
4. Duely (`ImportModal.tsx`) only accepts messages from the tab it opened and only from the platform's own https hosts (`lib/importMessage.ts`), then sends them to `POST /api/connections/:platform/import`. The backend validates everything again (`services/browserImport.ts`): sizes, dates, and links that must point to the platform's own hosts. No passwords or cookies are ever sent to Duely.
5. If the site blocks the link back to the opener (for example with a `Cross-Origin-Opener-Policy` header), the script copies the same JSON to the clipboard instead, and the dialog has a box to paste it into.

Notes:
- The script reads each site's HTML, so it can break when the site changes its markup. Only the matching `parse…` function in the script needs to change, and `frontend/public/duely-import.user.js` is the only place to look. The PrairieLearn reader is the most fragile: assessment due dates are shown as text like "100% until 11:59 PM, Tue, Sep 10" with no year or time zone, so Duely assumes the nearest year and the browser's time zone.
- Imported assignments are matched by id on every import, so student edits (done, estimates, plans) are kept. Items that disappear from the site are not removed.
- To add another site (Coursera, SmartPhysics, …): add its id to `IMPORT_PLATFORMS` (`backend/src/models/Assignment.ts`) and `IMPORT_HOSTS` (`browserImport.ts`), the frontend `ImportPlatformId` type and `lib/platforms.ts`, then add an adapter and an `@match` line in the script.
- Allowed hosts live in three places (backend `IMPORT_HOSTS`, frontend `lib/platforms.ts`, the script's `@match` lines). Add your school's PrairieLearn address to all three if it isn't there yet.

## Mock API
The frontend also includes an in-browser mock of the whole API ([MSW](https://mswjs.io)) in `frontend/src/mocks/`, for UI work without the backend. It is off by default. Its settings live in `frontend/.env.development`:

| Variable | Default | Effect |
|---|---|---|
| `VITE_USE_MOCKS` | `false` | Serve the non-auth endpoints from the mock API instead of the backend |
| `VITE_MOCK_AUTH` | `false` | With `VITE_USE_MOCKS=true`, also mock `/api/auth/*`, so the UI runs without the backend. The verification code is `123456`. |

Notes on the mock API:
- The MSW worker is committed at `frontend/public/mockServiceWorker.js`. If that file is missing, run `npx msw init public` in `frontend/`.
- Mock changes are saved in `localStorage`. Run `duelyResetMocks()` in the browser console to start over.
- The first Canvas connection attempt after each page load fails on purpose, so you can try the error and retry flow.
- Connecting Canvas checks the format of the pasted feed link, but then imports demo Canvas assignments instead of reading the feed.
- PrairieLearn and Gradescope imports are kept as sent (in `localStorage`), so the import script works against the mock API too.
- The request and response shapes are in `frontend/src/api/endpoints.ts` and `frontend/src/api/types.ts`; the backend returns the same shapes.

## API
Every endpoint except `/api/auth/*` requires a signed-in session and only sees that user's data.

| Method & path | Notes |
|---|---|
| `POST /api/auth/signup` `{ name, email, password }` | |
| `POST /api/auth/verify` `{ email, code }` | also signs the user in |
| `POST /api/auth/resend-code` `{ email }` | |
| `POST /api/auth/login` `{ email, password }` | returns `429` when the login rate limit is reached |
| `POST /api/auth/forgot-password` `{ email }` | requests a reset code for a verified account and returns a generic response |
| `POST /api/auth/reset-password` `{ email, code, password }` | consumes the code, changes the password, and revokes old sessions |
| `POST /api/auth/logout`, `GET /api/auth/me` | |
| `GET /api/courses`, `GET /api/assignments` | from connected calendar feeds and browser imports |
| `PATCH /api/assignments/:id` `{ status?, estimateHours? }` | |
| `GET /api/connections`, `POST /api/connections/:platform` `{ feedUrl }`, `DELETE /api/connections/:platform` | `canvas` and `coursera`: `feedUrl` is required (400 if invalid, 502 if the feed can't be read). Disconnecting hides assignments; reconnecting restores them with your edits |
| `POST /api/connections/:platform/import` `{ courses, items }` | `prairielearn` or `gradescope` only: saves assignments read by the student's browser (400 if the data is invalid or has no assignments). Connects the platform. `DELETE /api/connections/:platform` disconnects it like Canvas |
| `GET /api/sync`, `POST /api/sync` | re-reads connected Canvas and Coursera feeds, keeping status and estimates. A feed that can't be read is skipped (and logged) |
| `GET /api/plan/blocks`, `POST /api/plan/suggest`, `POST /api/plan` `{ from, to, blocks }` | `suggest` returns an unsaved draft; `POST /api/plan` replaces the saved plan for those days |

## Frontend scripts
```sh
npm run dev        # dev server
npm run build      # type-check + production build
npm run lint       # ESLint
npm test           # Vitest (planner, password rules, grouping, import messages, sign-up form)
```

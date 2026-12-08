# Duely

Every Canvas and Coursera due date, on one calendar, with a study plan.

- `backend/`: Express 5 + Mongoose API (accounts and sessions, courses, assignments, Canvas and Coursera calendar feeds, study plans)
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

If your database still has data from platforms Duely no longer supports or from old syllabus imports, remove it with `cd backend && npm run cleanup:demo`. It keeps accounts and Canvas and Coursera data, and is safe to run more than once.

### Accounts and security questions
Duely doesn't send email. Signup accepts any `@illinois.edu` address without verifying it, and signs the new account in right away.

At signup, each user picks 3 different security questions from a fixed list and answers them. Answers aren't case-sensitive, ignore extra spaces, and are stored only as bcrypt hashes. Accounts created before security questions existed are asked to set them up after they log in. Users can change their questions from the account menu; this asks for their current password.

### Password recovery

From the login page, choose **Forgot password?** and enter your account email. Duely shows that account's 3 security questions; answer all 3 and choose a new password. A successful reset signs out existing sessions and returns you to login. After 5 wrong attempts the account can't be reset for 15 minutes. An email with no account gets a believable set of questions instead of an error, so the page doesn't reveal which accounts exist.

### Authentication rate limits behind a proxy

Login allows up to 30 failed or in-flight requests per client IP in a one-minute window. A successful login releases its slot. Login and recovery limits run in each backend process and return `429` with `Retry-After` when exceeded. If deploying behind a reverse proxy, configure Express `trust proxy` for the addresses or subnets of the proxies you control and ensure the last trusted proxy replaces incoming `X-Forwarded-*` headers. Otherwise, Express rates all users coming through the same proxy as one client.

## Where the data comes from
Duely combines Canvas and Coursera. Both are read by the backend from the student's private calendar link.

| Platform | How | Stays up to date |
|---|---|---|
| Canvas | the student's private calendar feed (`.ics`), read by the backend | yes, on every sync |
| Coursera | the student's private learner-calendar link, read by the backend | yes, on every sync |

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

## Mock API
The frontend also includes an in-browser mock of the whole API ([MSW](https://mswjs.io)) in `frontend/src/mocks/`, for UI work without the backend. It is off by default. Its settings live in `frontend/.env.development`:

| Variable | Default | Effect |
|---|---|---|
| `VITE_USE_MOCKS` | `false` | Serve the non-auth endpoints from the mock API instead of the backend |
| `VITE_MOCK_AUTH` | `false` | With `VITE_USE_MOCKS=true`, also mock `/api/auth/*`, so the UI runs without the backend. |

Notes on the mock API:
- The MSW worker is committed at `frontend/public/mockServiceWorker.js`. If that file is missing, run `npx msw init public` in `frontend/`.
- Mock changes are saved in `localStorage`. Run `duelyResetMocks()` in the browser console to start over.
- The first Canvas connection attempt after each page load fails on purpose, so you can try the error and retry flow.
- Connecting Canvas checks the format of the pasted feed link, but then imports demo Canvas assignments instead of reading the feed.
- The request and response shapes are in `frontend/src/api/endpoints.ts` and `frontend/src/api/types.ts`; the backend returns the same shapes.

## API
Every endpoint except `/api/auth/*` requires a signed-in session and only sees that user's data.

| Method & path | Notes |
|---|---|
| `GET /api/auth/security-questions` | the questions to choose from |
| `POST /api/auth/signup` `{ name, email, password, securityAnswers }` | `@illinois.edu` addresses only. `securityAnswers` is 3 `{ questionId, answer }` with different questions. Creates the account and signs the user in |
| `POST /api/auth/login` `{ email, password }` | returns `429` when the login rate limit is reached |
| `POST /api/auth/forgot-password` `{ email }` | returns the account's 3 security questions (a stand-in set for unknown emails) |
| `POST /api/auth/reset-password` `{ email, answers, password }` | all 3 answers must match. Changes the password and revokes old sessions. `400` for wrong answers, `429` while locked out |
| `PUT /api/auth/security-questions` `{ password, securityAnswers }` | signed in; sets or replaces the user's questions. `400` with `code: "wrong_password"` if the password is wrong |
| `POST /api/auth/logout`, `GET /api/auth/me` | |
| `GET /api/courses`, `GET /api/assignments` | from connected Canvas and Coursera calendar feeds |
| `PATCH /api/assignments/:id` `{ status?, estimateHours? }` | |
| `GET /api/connections`, `POST /api/connections/:platform` `{ feedUrl }`, `DELETE /api/connections/:platform` | `canvas` and `coursera`: `feedUrl` is required (400 if invalid, 502 if the feed can't be read). Disconnecting hides assignments; reconnecting restores them with your edits |
| `GET /api/sync`, `POST /api/sync` | re-reads connected Canvas and Coursera feeds, keeping status and estimates. A feed that can't be read is skipped (and logged) |
| `GET /api/plan/blocks`, `POST /api/plan/suggest`, `POST /api/plan` `{ from, to, blocks }` | `suggest` returns an unsaved draft; `POST /api/plan` replaces the saved plan for those days |

## Frontend scripts
```sh
npm run dev        # dev server
npm run build      # type-check + production build
npm run lint       # ESLint
npm test           # Vitest (planner, password rules, grouping, platforms, sign-up form)
```

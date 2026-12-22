# Lumeo — Project Status

_Last updated: 17 December 2026 · after Phase 5, step 1, with the server tests run (112 passing)_

Lumeo is an original, Netflix-style streaming platform built from scratch as a MERN internship project.
This file records what is built, how it was verified, and what is still to do. It only claims
what has actually been implemented and tested.

## 1. Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS v4 |
| Backend | Node.js, Express 5, TypeScript |
| Database | MongoDB (Atlas) with Mongoose |
| Auth | JWT access token + rotating refresh token, both in httpOnly cookies |
| Validation | Zod (client and server) |
| Email | Nodemailer (optional SMTP; logged to console when not configured) |
| Planned | Groq API (recommendations), Razorpay Test Mode (billing), a charting library (admin) |

## 2. Phase tracker

| Phase | Scope | Status |
|---|---|---|
| 1 | Environment, project structure, Atlas, both apps running | **Done** (confirmed by you) |
| 2 | Design system, landing, auth screens, profile picker, browse, detail, search | **Done** (confirmed by you) |
| 3A | Models, auth, profiles, catalogue API, seed, integration tests | **Done** (30 tests) |
| 3B | Frontend connected to the real API | **Done** (confirmed by you) |
| 4a | Devices and sessions, suspicious sign-in, email notifications, account page | **Done** (confirmed by you) |
| 4b | Streaming (HTTP Range), progress, resume, Continue Watching, video player | **Done** (confirmed by you) |
| 4c | Series: next episode, skip intro, Kids restrictions | **Done** (confirmed by you; server tests pass) |
| 4d | Subscriptions and Razorpay billing | **Server tests pass (112); browser check still needed** |
| 4e | AI recommendations (Groq) | **Server tests pass (112); browser check still needed** |
| 4f-1 | Admin API: roles, content and user management, statistics, CSV, audit log | **Server tests pass (112); browser check still needed** |
| 4f-2a | Admin screens: dashboard charts, tables, bulk actions, CSV links, role changes | **Server tests pass (112); browser check still needed** |
| 4f-2b | Video and poster upload, title editing, series/season/episode management | **Server tests pass (112); browser check still needed** |
| 5-1 | Security review, small fixes, README with deployment checklist | **Done by reading the code; nothing was run** |
| 5-2 | Run every test suite, browser pass, bug fixes, performance and responsive checks | **Needs you: nothing has been run since 4b** |

## 3. Coverage of the six internship assignments

### Feature 3 — Authentication and session management (**implemented**)
- [x] Registration and login
- [x] JWT authentication (15-minute access token; refresh tokens rotate on every use)
- [x] Password hashing (bcrypt, cost 12)
- [x] Multiple profiles: create (max 5), rename, delete (at least one is kept), choose at sign-in
- [x] Device and session management: list devices, terminate one, sign out other devices, sign out everywhere
- [x] Suspicious login detection: sign-in from a never-seen browser/OS combination, or after 5+ failed attempts in 15 minutes
- [x] Email notifications: welcome, new/suspicious sign-in, password changed, signed out of all devices
- [x] Change password (signs out the other devices)
- [x] Secrets never exposed: refresh tokens stored as SHA-256 hashes, no hashes or user agents returned by the API
- [ ] Not verified: delivery through a real SMTP server (logic is tested; emails are captured in tests and logged in development)
- [ ] Not built: forgot-password / reset-by-email, email verification at registration

### Feature 5 — TV series (**partial**)
- [x] Data model: Title (movie or series), Season, Episode
- [x] Series details page with season selector, episode list and episode descriptions
- [x] Play any episode; separate progress per episode and per profile
- [x] Continue Watching shows the correct episode at the correct position
- [x] Play / Resume button picks the right episode (resume the unfinished one, else the next, else the first)
- [x] Code written, untested: next episode (8s countdown, Play now, Cancel; crosses seasons), Skip intro button
- [ ] Admin management of series and episodes (4f)
- [x] Code written, untested: Kids profiles limited to U and U/A 7+ in catalogue, streaming, progress and Continue Watching
- [ ] Series in watchlists and recommendations

### Feature 2 — Streaming and playback synchronization (**implemented, awaiting browser check**)
- [x] Video streaming with HTTP Range requests: single ranges (`a-b`, `a-`, `-n`) return `206` with `Content-Range`; unsatisfiable ranges return `416`; `HEAD` supported; malformed or multi-range headers get the whole file (allowed by the HTTP spec)
- [x] Playback progress saved in MongoDB, one row per profile per movie or episode
- [x] Continue Watching row on Browse, with progress bars and a "remove" button
- [x] Resume from the previous position (starts from 0 if barely started or finished)
- [x] Synchronized across devices: progress lives on the server, saved about every 10 seconds, on pause, on seek, on end and when the page is hidden or closed
- [x] Separate progress for each profile
- [x] Seeking (a seek is saved like any other position), interrupted requests (a dropped connection stops reading the file), expired sessions (the player renews the session and continues from where it was)
- [x] A delayed or retried save that arrives after a newer one is ignored (client timestamp check)
- [x] Custom player: play/pause, seek bar with buffered range, 10-second skips, volume, speed, full screen, keyboard shortcuts (Space/K, arrows, M, F), auto-hiding controls, resume banner with "Start over", buffering and error states
- [ ] Real content: only one invented 90-second sample clip exists (see limitations)
- [ ] Not verified in a browser: the player UI itself (autoplay behaviour, full screen, shortcuts). The streaming and progress logic underneath is tested.

### Feature 1 — AI recommendations (**code written, untested**)
- [x] Per-profile recommendations from watch history, genres, cast, language, popularity and feedback; a "Recommended for you" row on Browse
- [x] Feedback: More Like This, Not Interested, Already Watched (one choice per profile and title, newer replaces older)
- [x] Groq re-ranks the 30 best candidates; the final score combines the AI rank, similarity and popularity. Without a key, or if Groq fails or times out (6 s), it falls back to similarity and popularity only
- [x] Kids profiles only receive U and U/A 7+ titles
- [x] Caching (10 minutes per profile, cleared on feedback), pagination (`page`, `limit`) and no duplicate titles
- [x] Only genres, titles and cast names go to Groq, never names, emails or ids of users
- [ ] Not verified: a real Groq call (tests replace it); Browse row in a browser
- [ ] Limits: the cache is in memory (one server process); popularity counts profiles that watched a title; "maturity level" is used only for the Kids filter; new titles have `language` "English" by default and older seed titles are treated as English; series are not yet in watchlists (no watchlist feature exists)
### Feature 4 — Subscription and billing (**code written, untested**)
- [x] Three plans in INR (Basic ₹149, Standard ₹299, Premium ₹499 per 30 days) with device and screen limits
- [x] Razorpay Test Mode: order creation, payment signature check, webhook signature check on the raw body
- [x] Idempotent processing: the payment is marked paid by one atomic update, and each webhook event id is stored once
- [x] Upgrade (new payment), downgrade (scheduled for renewal, no charge), cancel (keeps access until the period ends), expiry (computed from the end date)
- [x] Billing page with plans, status and payment history; payment received and failed emails
- [x] Device limit and plan check on streaming, **only when `ENFORCE_SUBSCRIPTION=true`** (off by default so development still works)
- [ ] Not built: concurrent-stream limit (`maxStreams` is shown but not enforced), automatic renewal, refunds, proration, an admin payment view (4f)
- [ ] Not verified: a real Razorpay Test Mode payment; the tests use a fake order call and computed signatures
### Feature 6 — Admin dashboard (**backend and screens written, untested**)
- [x] Role-based access: every `/api/admin` request re-checks the role in the database, so removing an admin takes effect at once; admins cannot change their own role
- [x] Movie and series records: create, edit, publish or unpublish, bulk publish, unpublish or delete (delete also removes seasons, episodes, progress and feedback)
- [x] User management: search, filter, sort, paginate, promote or demote
- [x] Payments (filter by status, including failed), login activity (filter by failed or suspicious), audit log (every admin write and export)
- [x] Statistics: totals, revenue, active plans, views per day, revenue per day, most-watched titles, logins per day
- [x] CSV export of users, payments, titles and logins, with formula protection
- [x] `npm run make-admin -- email` creates the first admin
- [x] Screens (code written): `/admin` dashboard with four charts (recharts), `/admin/titles` (search, sort, pagination, create, bulk publish, unpublish, delete with confirmation), `/admin/users` (search, sort, role change with confirmation), `/admin/payments` (status filter), `/admin/activity` (login activity filters and audit log), CSV links, an "Admin" entry in the profile menu for admins
- [x] 4f-2b (code written, untested): edit page `/admin/titles/[id]` for details, featured and published flags; poster, backdrop and video upload with a progress bar; for series, add or delete seasons and episodes, episode description and intro times, per-episode video upload
- [x] Upload safety: only admins; extension whitelist; the file header is checked (MP4 or WebM, JPEG, PNG or WebP); random server-chosen file names; size limits (images 5 MB, video `MAX_VIDEO_MB`, default 500); old files are deleted when nothing uses them; the shared `sample.mp4` is never deleted
- [ ] Not built: profile management, disabling or deleting users, sorting on the payments and activity tables, editing episode details after creation (the API supports it; there is no form), reordering, video transcoding or thumbnails
- [ ] Not tested: any upload (the tests cover only the seasons and episodes API and the no-file case; no multipart upload test exists)
- [ ] Not verified: all of the above; none of it has been run
Groundwork that exists: a `role` field (`user` / `admin`), `requireRole` middleware, and a `LoginEvent`
history collection (kept 90 days) that the admin login-activity report will read. Admin accounts are created with `npm run make-admin`.

## 4. What the application does today

**Frontend routes**

| Route | Purpose |
|---|---|
| `/` | Landing page |
| `/login`, `/register` | Auth forms with validation and server error display |
| `/profiles` | Choose, add profiles; sign out |
| `/browse` | Featured hero and horizontal carousels (movies, series, genres) |
| `/title/[id]` | Title details; seasons and episodes for series |
| `/search` | Debounced search by title or cast, genre filters, "Load more" pagination |
| `/watch/[slug]` | Full-screen player (`?ep=<episodeId>` for series episodes) |
| `/billing` | Plans, subscribe, upgrade, downgrade, cancel, payment history |
| `/admin`, `/admin/titles`, `/admin/titles/[id]`, `/admin/users`, `/admin/payments`, `/admin/activity` | Admin dashboard (admins only) |
| `/account` | Manage profiles, devices and sessions, change password |
| `/design-system` | Component reference (colours, buttons, cards, skeletons, carousel) |

Shared UI: Button, Field, PosterCard, Carousel, Skeleton, Toast, ConfirmDialog, VideoPlayer, Navbar, Footer, Logo.
The navbar changes on scroll and has a profile menu (Switch profile, Account, Sign out).
Signed-out visitors are redirected to `/login`; visitors without a chosen profile go to `/profiles`.

**API endpoints** (all under `/api`)

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /health` | – | Status and database connection |
| `POST /auth/register`, `POST /auth/login` | – (rate-limited) | Create account / sign in |
| `POST /auth/refresh` | refresh cookie | Rotate tokens |
| `POST /auth/logout`, `GET /auth/me` | yes | Sign out this device / current user |
| `POST /auth/change-password` | yes (rate-limited) | Change password, sign out other devices |
| `GET /sessions` | yes | List active devices |
| `DELETE /sessions/:id` | yes | Sign out one device |
| `POST /sessions/revoke-others`, `POST /sessions/revoke-all` | yes | Sign out other devices / all devices |
| `GET/POST /profiles`, `PATCH/DELETE /profiles/:id` | yes | Manage the user's profiles |
| `GET /titles` | – | List with `q`, `type`, `genre`, `page`, `limit` |
| `GET /titles/featured`, `GET /titles/genres` | – | Hero title, genre list |
| `GET /titles/:slug` | – | Detail; includes seasons and episodes for a series (with `hasVideo`, never file names) |
| `GET /stream/movies/:slug`, `GET /stream/episodes/:id` | yes | Video bytes with Range support |
| `POST /progress` | yes | Save position (`profileId`, `kind`, `contentId`, `positionSec`, `durationSec`, `clientTs`) |
| `GET /progress` | yes | Saved position and where to resume for one item |
| `GET /progress/title/:slug` | yes | Progress for a movie, or every watched episode of a series |
| `GET /billing/plans` | – | The three plans |
| `GET /billing`, `GET /billing/payments` | yes | Current plan, payment history |
| `POST /billing/checkout`, `/verify`, `/downgrade`, `/cancel` | yes | Start payment, confirm it, schedule downgrade, cancel |
| `/api/admin/*` | admin | `stats`, `users`, `users/:id/role`, `titles`, `titles/bulk`, `titles/:id` (get, edit, video, poster, backdrop, seasons), `seasons/:id`, `episodes/:id`, `payments`, `logins`, `audit`, `export/:kind` |
| `GET /recommendations` | yes | Ranked picks for a profile (`profileId`, `page`, `limit`) |
| `POST /recommendations/feedback` | yes | `more_like_this`, `not_interested` or `already_watched` |
| `POST /billing/webhook` | Razorpay signature | Payment captured / failed events |
| `GET /continue-watching`, `DELETE /continue-watching/:titleId` | yes | The profile's unfinished titles / remove one |

**Database collections:** `users`, `profiles`, `sessions` (TTL cleanup), `loginevents` (90-day TTL),
`auditlogs`, `feedbacks`, `subscriptions`, `payments`, `webhookevents`, `titles`, `seasons`, `episodes`, `watchprogresses`.

## 4c notes
- Stream URLs now take `?profile=<id>`. Without it, only U and U/A 7+ titles play.
- Catalogue endpoints accept `kids=1`; this is display filtering. The client keeps a `lumeo_kids` cookie for server-rendered pages.
- Intro times are seeded as 5s to 15s. Run `npm run seed` again.
- A viewer can still switch to an adult profile: there is no profile PIN.

## Security review (Phase 5, step 1)
Done by reading the code, not by an external audit or a penetration test.
- **Checked and fine:** passwords hashed with bcrypt; refresh tokens stored hashed and rotated; httpOnly cookies, `Secure` in production; every admin request re-checks the role in the database; payment and webhook signatures compared in constant time; webhook events processed once; uploads restricted by type, header, size and name; CSV exports protected against spreadsheet formulas; search input escaped before use in a regular expression; error details hidden in production; request bodies validated with Zod, which also drops unknown fields.
- **Changed in this step:** poster and backdrop addresses must be http or https; payment endpoints are rate-limited (30 per 10 minutes); a `TRUST_PROXY` setting was added so IP addresses and rate limits work behind a proxy.
- **Still open:** no forgot-password or email verification; no CSRF token (cookies are `SameSite=Lax`, which blocks cross-site requests only while the site and API share a registrable domain); no rate limit on most other endpoints; no concurrent-stream limit; no profile PIN, so a Kids profile can be switched off; no admin two-factor sign-in; uploaded files live on local disk; no virus scan or transcoding of uploaded videos; `npm audit` was not run.

## 5. How it has been verified

| Check | Result |
|---|---|
| Backend integration tests (`npm test` in `server`) | **81 / 81 passing** against a real MongoDB 8: 30 for auth, profiles and catalogue; 17 for devices, suspicious sign-in, emails, sessions and password; 34 for the Range parser, streaming (byte-exact ranges, seeks, aborted connections, path traversal, revoked sessions), per-profile progress, stale-write handling and Continue Watching |
| Server typecheck and production build (after 5-1) | Passing |
| Client typecheck (after 4f-2a, temporary tsconfig) | Passing; lint, production build and browser check not done |
| Admin screens and uploads in a browser | **Not checked by anyone** |
| README and `.gitignore` | Added; the deployment steps have not been followed by anyone |
| Server integration tests (`npm test`, real MongoDB 9.0.9 in my workspace) | **112 / 112 passing**: 81 earlier, 6 Kids, 9 billing, 7 recommendation, 9 admin |
| Client lint and production build (4b) | Passing |
| Real video: ffprobe and ffmpeg read the sample over HTTP and seeked to 0:05 and 1:00 using Range requests; the API answered `206`; the decoded frame at the 60-second seek showed the burned-in timer `00:01:00.000` | Passing |
| Client API layer run against the real server (token refresh, two simulated devices, profiles, sessions, streaming with an expired session, progress sync, Continue Watching) | Passing; these were one-off scripts and are **not** part of the repository |
| Phases 1 to 3 in your browser | Confirmed by you |
| Phases 4a in your browser | Confirmed by you |
| Phase 4b in a browser (player, resume, Continue Watching row) | **Not yet checked by anyone** |
| `npm test` on your Atlas cluster | Not yet confirmed (the same tests pass on my local MongoDB) |

Bugs found and fixed by testing so far (the first three from earlier phases; 4 to 6 came from running the 4d to 4f tests):
1. Renaming a Kids profile silently turned it into an adult profile (update schema inherited a default).
2. Silent token refresh skipped `/api/auth/me`, so a returning user with an expired access token would have appeared signed out.
3. The footer's `new Date()` broke static rendering under Next.js cache components.
4. Invalid input to the admin, billing and recommendation APIs returned HTTP 500 instead of 400 (Zod errors were not handled).
5. Admin season and episode responses had no `id` field, so the admin series screen could not have worked.
6. Three tests had wrong expectations (billing history count, webhook test order, an AI-order assertion) and were corrected.

## 6. Run it

```bash
# server (in lumeo/server)
npm install
npm run seed        # loads 12 sample titles and links them to the sample video (safe to run twice)
npm run dev         # http://localhost:5000
npm test            # needs TEST_MONGODB_URI (database name must end in _test)

# client (in lumeo/client)
npm install
npm run dev         # http://localhost:3000
```

**Server `.env`**

| Variable | Required | Notes |
|---|---|---|
| `MONGODB_URI` | yes | Atlas connection string |
| `ACCESS_TOKEN_SECRET` | yes | 32+ characters; generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CLIENT_URL` | yes | `http://localhost:3000` |
| `PORT`, `ACCESS_TOKEN_TTL_MIN`, `REFRESH_TOKEN_TTL_DAYS` | no | 5000, 15, 30 |
| `VIDEO_DIR` | no | Folder with video files, relative to `server`; default `storage/videos` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | no | Leave empty to print emails to the console |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | for billing | Razorpay Test Mode keys |
| `RAZORPAY_WEBHOOK_SECRET` | for webhooks | The secret you set on the webhook in the Razorpay dashboard |
| `GROQ_API_KEY`, `GROQ_MODEL` | for AI ranking | Free key from console.groq.com; model defaults to `llama-3.3-70b-versatile` |
| `ENFORCE_SUBSCRIPTION` | no | `true` requires a plan and respects device limits when streaming; default `false` |
| `IMAGE_DIR`, `PUBLIC_API_URL`, `MAX_VIDEO_MB` | no | Poster folder (`storage/images`), public address of the API used in poster URLs (default `http://localhost:PORT`), video size limit |
| `TEST_MONGODB_URI` | for tests | A separate `..._test` database; it is wiped on every run |

**Client `.env.local`:** `NEXT_PUBLIC_API_URL=http://localhost:5000`

Never commit `.env` files.

## 7. Known limitations

- **Video content:** every movie and episode plays the same invented 90-second test clip (`server/storage/videos/sample.mp4`, a test pattern with a running timer). Admins can now upload real videos (4f-2b). Playback is a single progressive MP4 per title; there is no adaptive bitrate (HLS/DASH).
- **Streams are only gated by plan and device limits when `ENFORCE_SUBSCRIPTION=true`.** The concurrent-screen limit is not enforced.
- **Artwork:** posters and banners are generated gradients; there are no images yet. Admins can now upload posters (4f-2b).
- **Sample content:** the 12 titles are invented seed data for development, not a real library.
- **Kids filtering** now applies to recommendations too.
- **Unknown title** pages show "Title not found" with HTTP 200 because of streaming. Cosmetic; planned for the polish phase.
- **Search** is a case-insensitive substring match. Fine for a small catalogue; MongoDB Atlas Search would replace it at scale.
- **Client IP** shown in the device list is the direct connection address. Behind a reverse proxy the server needs `trust proxy`, to be set during deployment.
- **Uploads and posters:** poster files are served by the API at `/media/images`; if the site and API end up on different sites, the image policy (`crossOriginResourcePolicy`) must be relaxed. Uploaded files are stored on local disk, which many hosts wipe on redeploy.
- **Deployment:** the cookies use `SameSite=Lax`, which works for `localhost`. If the site and API end up on different domains, this must change to `SameSite=None; Secure`.
- **No forgot-password flow** and no email verification yet.
- **Refresh rotation:** if two browser tabs refresh at the same instant, the client shares one refresh within a tab, but separate tabs could race; the server would then end that session and the user signs in again. Safe, but worth knowing.

## 8. Next steps

1. You: run `npm test` on Atlas, `npm run lint` and `npm run build` in the client, then walk through every feature in the browser, and send me what fails.
2. **5-2:** I fix what you find, then performance and responsive checks.
5. **4f Admin:** RBAC dashboard, content and user management, video upload, analytics, CSV export, audit log.
6. **5:** end-to-end testing, security review, performance, README and deployment guide.

## 9. Repository layout

```
lumeo/
├── client/src/
│   ├── app/            (app)/browse|search|title/[id]|account, (auth)/login|register, (player)/watch/[slug], profiles, design-system
│   ├── components/     account/, auth/, browse/, layout/, player/, title/, ui/
│   └── lib/            api.ts (refresh logic), *-api.ts, validation.ts, types.ts, utils
└── server/src/
    ├── config/         env.ts (validated), db.ts
    ├── models/         User, Profile, Session, LoginEvent, Title, Season, Episode, WatchProgress
    ├── routes/ controllers/ services/ validators/ middleware/ utils/
    ├── scripts/        seed.ts, seed-data.ts
    ├── storage/videos/ sample.mp4 (development test clip)
    └── tests/          api.test.ts, security.test.ts, stream.test.ts
```

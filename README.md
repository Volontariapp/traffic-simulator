# traffic-simulator

Standalone daemon that generates realistic, continuous activity on the Volontariapp platform, plus a separate load ramp tool (`yarn load`) that measures the platform's limit.

## Overview

- **Paris live events**: keeps `EVENTS_PER_DISTRICT` (default 3) events live (`EVENT_STATE_IN_PROGRESS`) in each of the 20 Paris arrondissements (75001 to 75020), with real GPS coordinates.
- **Realistic event lifecycle**: an opening post with a themed photo uploaded through the gateway storage flow (`/storage/upload-url`, then `/storage/files/:id/confirm`), virtual volunteers joining, a closing post with a wrap-up photo, then `EVENT_STATE_FINISHED`.
- **Optional mass seed**: with `INITIAL_MASS_SEED=true`, creates `MASS_EVENTS_COUNT` (default 150) future or recent past events at startup.
- **Social activity**: reactions on posts from real users, a follow graph between virtual actors, background likes and comments, and followers for real accounts.
- **Events around real users**: live events created near the positions of active users, wherever they are.
- **Load ramp**: a separate CLI that raises the request rate step by step and stops automatically when the platform degrades.

Everything goes through the public REST API of `api-gateway`, with virtual accounts (actors). The simulator never talks to a microservice or a database directly.

## Getting started

Prerequisites: Node.js 24 (the version of the Docker image), Yarn 4 (Corepack), and a running `api-gateway`.

```bash
yarn install
API_GATEWAY_URL="http://localhost:3000" TICK_INTERVAL_MS=5000 yarn dev
```

| Script | Command |
| :--- | :--- |
| `yarn dev` | Runs the daemon from source (`tsx src/index.ts`) |
| `yarn build` / `yarn start` | Compiles to `dist/` and runs the compiled daemon |
| `yarn load` | Load ramp (`src/load.ts`) |
| `yarn load:setup` / `yarn load:cleanup` | Load write pool setup and cleanup (`src/load-admin.ts`) |
| `yarn test` | Unit tests (`node --test` on `test/**/*.test.ts`) |
| `yarn typecheck` | Type-checks sources and tests |
| `yarn format` | Prettier on `src/` |

### Light mode on a development machine (`SIMULATOR_MODE=nearby`)

The full daemon logs in hundreds of accounts and keeps 60 events alive in Paris: too much for a laptop. `SIMULATOR_MODE=nearby` only runs the "local people" pool (`LOCAL_ACTORS`, 20 by default) around the given centers. These same accounts like and comment posts (background activity on simulator posts, reactions to posts of every other account) and join the events of every other account. The main pool, the 20 arrondissements, the mass seed, the follow graph and the followers of real accounts are off. Keep `AMBIENT_ACTIONS_PER_SEC` low (1 or 2) for 20 accounts. A center is required: `LOCAL_CENTERS` or the simulator ADMIN account, otherwise the daemon refuses to start.

```bash
SIMULATOR_MODE=nearby LOCAL_CENTERS="48.8566,2.3522" API_GATEWAY_URL="https://<gateway>" yarn dev
```

Against a local backend (`NODE_ENV=local`), events get no coordinates (see below): they exist but do not show up around you on the map.

### Tests

```bash
yarn typecheck
yarn test
```

## Core configuration

| Variable | Default | Role |
| :--- | :--- | :--- |
| `API_GATEWAY_URL` | `http://localhost:3000` | Gateway base URL |
| `TICK_INTERVAL_MS` | `8000` | Main loop interval |
| `EVENT_LIFESPAN_SEC` | `180` | Lifespan of a Paris live event |
| `EVENTS_PER_DISTRICT` | `3` | Live events kept per arrondissement |
| `PARALLEL_DISTRICT_BATCH` | `4` | Arrondissements processed in parallel per wave |
| `INITIAL_MASS_SEED` | `false` | Seeds mass events at startup |
| `MASS_EVENTS_COUNT` | `150` | Number of mass events to seed |

## Social reactions on posts

When a real user (outside the simulator pool) publishes a post, the simulator detects it (scan every 4 s) and schedules a full timeline: 12 to 25 likes (about 40% in the first 20 seconds, the rest over 3 minutes) and 4 to 8 comments (the first one between 4 and 9 s). An actor likes and comments a given post only once. Posts that already exist at startup receive no reaction.

| Variable | Default | Role |
| :--- | :--- | :--- |
| `POST_SCAN_INTERVAL_MS` | `4000` | New post scan interval |
| `REACTION_TICK_MS` | `1000` | Step at which due reactions are executed |
| `POST_LIKES_MIN` / `POST_LIKES_MAX` | `12` / `25` | Likes per post |
| `POST_COMMENTS_MIN` / `POST_COMMENTS_MAX` | `4` / `8` | Comments per post |
| `TARGET_ACTORS` | `120` | Main actor pool size (300 in production) |
| `ACTOR_BATCH_PAUSE_MS` | `1000` | Pause between two batches of account creation or renaming |
| `FORCE_IDENTITY_SYNC` | `false` | Checks and fixes the pseudo of every account at startup |

Pseudos and bios are generated deterministically (`src/actors/actor-identity.ts`). Existing accounts are renamed in place (`PATCH /users/me`), so their history is kept. To avoid rewriting 300 accounts on every redeploy, the simulator first reads three sentinel accounts (first, middle, last, `GET /users/me`): if they already carry their target pseudo, the phase is skipped. Otherwise every account is read and only the ones that differ are written. `FORCE_IDENTITY_SYNC=true` forces this full check (a single mismatch outside the sentinels is not detected otherwise).

## Session renewal on 401

Access tokens expire. Any authenticated request that gets a 401 (API client and media upload) triggers a renewal of that actor's session, then is replayed once with the new token:

1. `POST /users/refresh` with the actor's refresh token;
2. as a fallback, log in again with email and password (3 attempts).

Concurrent 401s for the same actor share a single network renewal. A second 401 after renewal is not replayed (no loop). Renewals are logged as one aggregated line every 10 s.

As a prevention, the simulator checks the `exp` claim of access tokens every `TOKEN_CHECK_INTERVAL_SEC` seconds and renews the ones that expire in less than `TOKEN_REFRESH_AHEAD_SEC`. A 401 therefore only shows up when this preventive renewal failed. This check is paused during the sleep window.

| Variable | Default | Role |
| :--- | :--- | :--- |
| `TOKEN_REFRESH_AHEAD_SEC` | `300` | Renews a token that expires within this delay |
| `TOKEN_CHECK_INTERVAL_SEC` | `60` | Expiry check interval |

## Events around users

So that a real user sees activity near them, wherever they are, the simulator creates live events within a radius around each center. The Paris events and the main pool are unchanged. Disabled while no center is given.

**Where the centers come from**
- **Automatically**: with `SIMULATOR_ADMIN_EMAIL` and `SIMULATOR_ADMIN_PASSWORD` (a dedicated ADMIN account), the simulator reads `GET /ranking/admin/active-locations` at each wave. The route returns the positions of users who sent one in the last `LOCAL_ACTIVE_MAX_AGE_MIN` minutes, rounded to 1 km and deduplicated, with no identifier. Simulator accounts never send a position: only real users show up. When a user closes the app, their cell leaves the list after this delay.
- **Manually**: `LOCAL_CENTERS="lat,lng;lat,lng"`, in addition or instead. Useful to force a test location.
- If the automatic read fails (route unavailable, credentials refused), the wave goes on with the fixed centers.

**What a wave does** (every `LOCAL_EVENTS_INTERVAL_SEC`, 5 min)
- `LOCAL_EVENTS_MIN` to `LOCAL_EVENTS_MAX` events per center, with at most `LOCAL_MAX_CENTERS` centers (fixed centers first, then a random draw among the cells).
- Each event is placed on a point drawn uniformly within the radius. A discovered position is rounded to 1 km: the radius of its cell is reduced by 710 m (half the diagonal) so that the event stays within `LOCAL_RADIUS_METERS` of the user, or nearly, wherever they are in the cell.
- The point is converted to a real address (OpenStreetMap Nominatim reverse geocoding, at most 1 request per second): `post-processor-event` then geocodes this address and sets the coordinates. If the point has no address, 3 points are tried before giving up on the event.
- Same lifecycle as the Paris events (cover, opening post, participants, check-in, wrap-up, closing), with a duration of `LOCAL_EVENT_LIFESPAN_SEC`.
- Organizers and participants come from a separate pool of `LOCAL_ACTORS` accounts (`local.NNNN@simulator.volontariapp.test`), with pseudos and bios that mention no arrondissement. Their posts trigger no automatic reaction.
- The sleep window applies: no wave during the drain, events closed when the window starts.

**Privacy**: the simulator neither logs nor stores positions; it only keeps the cells of the last read in memory. The route is restricted to admins on the gateway and in `ms-ranking`.

| Variable | Default | Role |
| :--- | :--- | :--- |
| `SIMULATOR_MODE` | `full` | `full`: whole simulator; `nearby`: only the local pool around the centers (light mode) |
| `SIMULATOR_ADMIN_EMAIL` / `SIMULATOR_ADMIN_PASSWORD` | empty | Simulator ADMIN account (secret): enables reading positions |
| `LOCAL_CENTERS` | empty | Fixed centers `lat,lng;lat,lng` |
| `LOCAL_MAX_CENTERS` | `10` | Maximum centers per wave |
| `LOCAL_ACTIVE_MAX_AGE_MIN` | `30` | Maximum age of a position considered active |
| `LOCAL_ACTORS` | `40` (`20` in `nearby` mode) | "Local people" accounts, on top of `TARGET_ACTORS` |
| `LOCAL_RADIUS_METERS` | `2000` | Radius around each center |
| `LOCAL_EVENTS_INTERVAL_SEC` | `300` | Delay between two waves |
| `LOCAL_EVENTS_MIN` / `LOCAL_EVENTS_MAX` | `1` / `2` | Events per wave and per center |
| `LOCAL_EVENT_LIFESPAN_SEC` | `900` | Duration of a live event |
| `LOCAL_GEOCODER_USER_AGENT` | `VolontariApp-TrafficSimulator/1.0` | User-Agent sent to Nominatim |

Locally (`NODE_ENV=local`), `post-processor-event` skips geocoding: events then have no coordinates.

## Post titles

Every post looks like one a real volunteer would write. `src/templates/post-conformity.ts` holds the rules, and `ApiClient.createPost` and the ramp's `post-cycle` both go through them, so a non-conforming post is never sent:

- title of 3 to 100 characters, text of 10 to 1000 (the bounds of the nativapp form);
- no square brackets or other technical characters (`[ ] { } < > # _`), no random code (a word mixing at least two letters and two digits, such as `AB12` or `1a2b3c4d`), no technical word (`charge`, `fixture`, `test`...).

`posts.title` is unique across the whole table (`UQ_posts_title` in ms-post). Opening and closing posts are titled `<lead> : <action> à <place>, <day>` (`src/templates/post-titles.ts`): uniqueness comes from the date, then the time and another lead, tried in turn when the gateway answers 409. The ramp gives each `load.NNNN` account its own title: it has at most one live post, deleted after 60 s.

## Images

Every simulator event has a cover and every simulator post has a photo, or they are not created: `ApiClient.createPost` refuses a post without `fileIds`, and the live engine skips an event whose cover upload failed. There is no fallback image: if the source photo cannot be downloaded, nothing is uploaded. Each failing upload step is logged (`[MediaUploader]`). The photo store sits behind Cloudflare Access: set `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` (together) and they are sent on the presigned upload only, never to the gateway. The gateway expects the numeric `EntityType` of `@volontariapp/contracts` (`ENTITY_TYPE_POST = 1`, `ENTITY_TYPE_EVENT_COVER = 4`).

Photos rotate across the whole process (`src/media/photo-rotation.ts`): the least recently used photo of the theme is picked, so two nearby posts or events never share an image while the theme has others. Each theme has its own cover, opening and closing photos plus a gallery of verified Pexels photos (`src/media/photo-gallery.ts`).

## Relationships, background activity and scaling up

Three engines make the network look like a real community. They run in the same pod as the rest and honor the sleep window.

**Follow graph between actors** (`SocialGraphEngine`). Each actor of the main pool follows `SOCIAL_FOLLOWS_MIN` to `SOCIAL_FOLLOWS_MAX` others, with a preference for popular accounts (long tail: a few heavily followed accounts, most lightly followed), and `SOCIAL_RECIPROCITY_PERCENT`% of the targets follow back. The plan is a pure function of the emails (`src/social/follow-plan.ts`): a redeploy finds exactly the same links, and a missing actor does not change the others' links. At startup, three sentinel links (first, middle, last) are read with `GET /social/users/:id/is-following`: if they exist, nothing is written. Otherwise the plan is applied in the background, `SOCIAL_FOLLOW_CONCURRENCY` calls at a time with `SOCIAL_FOLLOW_PAUSE_MS` between two batches, so as not to saturate `ms-social` and Neo4j. A 409 (link already present) counts as a success. With 1500 actors: about 34,000 links, around thirty minutes the first time. `FORCE_SOCIAL_SYNC=true` replays the whole plan.

**Background activity** (`AmbientActivityEngine`). Actors continuously like and comment the simulator's posts (Paris and local events, the latest 50 posts reread every 15 s). An actor likes and comments a given post only once, comment texts do not repeat on the same post, and posts from accounts an actor follows weigh 4 times more in its draw. Posts from real users are excluded: `UserReactionEngine` handles them with its own timeline. An optional burst (`AMBIENT_BURST_SIZE`) reproduces a spike of simultaneous users; `AMBIENT_MAX_CONCURRENCY` caps the number of in-flight calls, burst included.

**Followers for real accounts** (`RealUserFollowEngine`). With the simulator ADMIN account, the whole `GET /users` list is read (pages of 500) every `REAL_USERS_SCAN_INTERVAL_SEC` seconds. Each new real account (not an actor, not an email of the simulator domain, not the admin account) is followed by `REAL_FOLLOWERS_MIN` to `REAL_FOLLOWERS_MAX` randomly drawn actors, spread between 5 s and 10 min to avoid a burst of notifications. `REAL_FOLLOW_EXISTING=true` also covers accounts already present at startup; a restart creates neither duplicates nor new notifications (409). The list has no date and no guaranteed order: the engine compares against the set already seen.

| Variable | Default | Role |
| :--- | :--- | :--- |
| `SOCIAL_GRAPH_ENABLED` | `true` | Enables the follow graph |
| `SOCIAL_FOLLOWS_MIN` / `SOCIAL_FOLLOWS_MAX` | `5` / `30` | Outgoing follows per actor |
| `SOCIAL_RECIPROCITY_PERCENT` | `30` | Share of targets that follow back |
| `SOCIAL_FOLLOW_CONCURRENCY` | `10` | Concurrent follow calls while building the graph |
| `SOCIAL_FOLLOW_PAUSE_MS` | `500` | Pause between two write batches |
| `FORCE_SOCIAL_SYNC` | `false` | Replays the whole plan despite the sentinels |
| `AMBIENT_ENABLED` | `true` | Enables background activity |
| `AMBIENT_ACTIONS_PER_SEC` | `8` | Continuous rate (likes and comments) |
| `AMBIENT_COMMENT_PERCENT` | `15` | Share of actions that are comments |
| `AMBIENT_MAX_LIKES_PER_POST` / `AMBIENT_MAX_COMMENTS_PER_POST` | `150` / `25` | Caps per post |
| `AMBIENT_BURST_SIZE` | `0` | Actions per burst (0: no burst) |
| `AMBIENT_BURST_INTERVAL_MIN` | `30` | Delay between two bursts, in minutes |
| `AMBIENT_MAX_CONCURRENCY` | `250` | Maximum concurrent calls |
| `REAL_FOLLOWERS_ENABLED` | `true` | Enables followers for real accounts (ADMIN account required) |
| `REAL_FOLLOWERS_MIN` / `REAL_FOLLOWERS_MAX` | `6` / `15` | Actors that follow each real account |
| `REAL_USERS_SCAN_INTERVAL_SEC` | `120` | User list read interval |
| `REAL_FOLLOW_EXISTING` | `true` | Includes accounts already present at startup |

**Going to 1500 actors.** `TARGET_ACTORS=1500` (and `LOCAL_ACTORS=200`). The main pool now skips the pseudos of the local pool (`reservedLocalPseudos`), which is required beyond 1000 actors; the first 1000 actors keep exactly their identity. The organizer role stays at 25% of the pool: accounts with index 75 to 374, volunteers until then, become organizers in memory (their stored bio is not rewritten, only the pseudo is reconciled). Startup logs in or creates 1500 accounts in batches of 20 (password hashing in `ms-user`) and waking up after the sleep window refreshes 1500 sessions: expect several minutes. Measure before adding pods: the bottleneck is the gateway, `ms-social` and `ms-post`, not this process.

## Sleep window

Between `SLEEP_START_HOUR` and `SLEEP_END_HOUR` (time zone `SLEEP_TIMEZONE`), the simulator stops calling the API: no events, no reactions. `SLEEP_DRAIN_SEC` before the start, event creation is suspended; when the window starts, events still active are closed. On wake-up, actor sessions are refreshed. The pod stays alive, only the traffic stops.

| Variable | Default | Role |
| :--- | :--- | :--- |
| `SLEEP_ENABLED` | `false` | Enables the sleep window |
| `SLEEP_START_HOUR` / `SLEEP_END_HOUR` | `0` / `8` | Bounds (local hour, the window may span midnight) |
| `SLEEP_TIMEZONE` | `Europe/Paris` | IANA time zone |
| `SLEEP_DRAIN_SEC` | `300` | Drain margin before the window |

## Load ramp (`yarn load`)

A tool separate from the activity simulator: it looks for the project's limit by raising the rate step by step. Run it from a machine outside the cluster (otherwise the load consumes the RAM of the host being measured). By default it only reads.

```bash
LOAD_BASE_URL="https://<gateway>" LOAD_STEPS="50,100,200" yarn load
```

First turn off the simulator's background activity (`AMBIENT_ACTIONS_PER_SEC=0` or scale the deployment to 0 replicas): it adds to the measured rate.

- Open loop: the rate is held by the clock, it does not drop when the server slows down. In-flight requests are capped (`LOAD_MAX_IN_FLIGHT`); beyond that they are counted as `dropped` and count as errors.
- Automatic stop: `LOAD_ABORT_WINDOWS` consecutive windows (of `LOAD_WINDOW_SECONDS`) with errors (5xx, network, timeout, dropped) or 429s above `LOAD_ABORT_ERROR_RATE`, or a p95 above `LOAD_ABORT_P95_MS`. A sustained 429 also stops the ramp: a rate limit answers fast, and without this rule the step would look healthy while it no longer measures the application. 206 responses (gateway fallback) are counted separately.
- Public gateway behind Cloudflare Access: export the same variables as `nativapp/.env` (`CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, set together). They are sent as `CF-Access-Client-Id` and `CF-Access-Client-Secret` (actor logins included), and are never logged nor written to the report.
- macOS: raise the file descriptor limit before the run (`ulimit -n 10240`); the default value (256) cuts connections well before 1,000 req/s.
- Confirmation before each step (`LOAD_CONFIRM=false` to turn it off). Ctrl+C ends the current window.
- Every request carries `X-Load-Test: 1` to filter the traffic in Datadog. The timestamps of each step are in the report.

**Routes mode (default).** `LOAD_MODE=routes` sends the reference requests. Five routes are available (`events-list`, `events-list-app`, `posts-list`, `me`, `is-following`); the default mix uses four of them (`events-list:40,posts-list:30,me:20,is-following:10`).

**App mode (reads of the whole application).** `LOAD_MODE=app` replaces the reference routes with the reads nativapp actually sends, mix `app-v1` (`src/load/app/app-profile.ts`, hypothetical weights to recalibrate against Datadog): home on `GET /ranking/feed` and the likes summary (`POST /social/likes-summary`, a read), swipe on `GET /ranking/events`, event search (swipe fallback and live map), event detail, participants, linked posts, comments, profiles, `is-following`, personal lists, leaderboard. Detail routes target a post, an event or a user seen in a previous response; while none is known, the request goes to the list that provides one and is counted under that name. Before the first step, 5 actors read 4 lists (outside the measurement) to fill these identifiers. Profile writes are not executable yet.

```bash
LOAD_MODE=app LOAD_STEPS="10" LOAD_STEP_SECONDS=60 yarn load
LOAD_MODE=app LOAD_MIX="ranking-feed:3,likes-summary:2,me:1" yarn load   # subset of the app routes
```

**Write pool and cleanup.** Ramp writes only come from `load.NNNN@simulator.volontariapp.test` accounts (a third pool, with pseudos distinct from the main and local pools) and only target pool objects: fixture events in DRAFT (titled like association meetings, `fixtureEventTitle`; those still carrying the old `[charge] ` prefix are recognised too; never published, so absent from the ranking and from real users' lists) and the other load accounts.

```bash
yarn load:setup                  # creates missing accounts and LOAD_FIXTURE_EVENTS DRAFT events (once)
yarn load:cleanup --dry-run      # counts what the pool wrote, without touching anything
yarn load:cleanup                # removes follows, wishes and participations, then rereads everything (exit code 2 if something remains)
yarn load:cleanup --purge        # also removes the fixture events
```

Cleanup reads the social graph lists (`/social/follows`, `/social/events/{wished,participated}`), only removes relations to pool objects, and reports the others without touching them. Outside `setup`, a missing account is skipped, never created. Variables: `LOAD_POOL_ACTORS` (200), `LOAD_FIXTURE_EVENTS` (10), plus `LOAD_BASE_URL` and the Cloudflare Access token as for `yarn load`.

**Writes in app mode (`LOAD_WRITES`).** Absent or `off`: reads only. `default`: the writes real users do not see, wish and participation (toggles on the pool's DRAFT events), follow and unfollow between load accounts, swipe passes (batches of 5) on these events. An explicit list goes further: `ranking-refresh`, `like-toggle`, `comment-cycle`, `post-cycle` (pool text posts, visible in feeds during their 60 s life, comments living 30 s). `location` and `event-cycle` are refused. Each write comes from a `load.NNNN` account (pool token, not the token of the reading actor); a pair already in flight is not replayed; a 409 or a 404 resynchronizes the state. At the end of the ramp, pool cleanup runs on its own and rereads everything (exit code 2 if something remains). Prerequisite: `yarn load:setup`.

```bash
LOAD_MODE=app LOAD_WRITES=default LOAD_STEPS="10" LOAD_RAMP_UP_SECONDS=10 yarn load
LOAD_MODE=app LOAD_WRITES=default,like-toggle,comment-cycle,post-cycle yarn load   # second pass
```

**Asynchronous effects probe.** When `like-toggle` or `comment-cycle` are enabled, the first `LOAD_PROBE_SOCKETS` (20) load accounts open a socket like nativapp (`/api/v1/socket.io`, websocket). Each like or comment accepted by the gateway waits for its `post.liked` or `post.comment.created` message addressed to the emitter (`isEmitter: true`): the delay covers outbox, Redis Stream, ws-service post-processor and delivery. Per window: received, lost (beyond `LOAD_PROBE_LOST_AFTER_MS`, 60 s), p50 and p95. Automatic stop if the p95 exceeds `LOAD_ABORT_ASYNC_P95_MS` (30 s) or if more than `LOAD_ABORT_ASYNC_LOST_RATE` (2%) of effects are lost, two windows in a row. The default writes (wish, participation, follow, pass) send no WebSocket message: they are tracked by the `async.log` recorder of the `volontariapp-load-ramp` skill. Warning: ws-service also broadcasts each like and comment to all connected clients (`broadcastExcept`), real users included.

**Cold start and fast ramp-up.** By default, each step starts at full rate and its first `LOAD_WARMUP_SECONDS` seconds are discarded. To measure what users experience during an attack, read the beginning separately:

```bash
# sudden attack: 0 to 200 req/s at once, the first 10 seconds read second by second
LOAD_STEPS="200" LOAD_WARMUP_SECONDS=0 LOAD_ONSET_SECONDS=10 yarn load
# fast ramp-up: 0 to 300 req/s in 5 s, then 60 s of measurement
LOAD_STEPS="300" LOAD_RAMP_UP_SECONDS=5 LOAD_WARMUP_SECONDS=0 LOAD_ONSET_SECONDS=15 yarn load
```

The step onset files each request under the second it was sent (a request sent at second 2 that answers in 8 s counts in second 2). It appears in the final table ("Debut de palier") and, second by second, in `steps[].onset.series` of the JSON report. The automatic stop also applies during the onset: to let a slow start through, raise `LOAD_ABORT_WINDOWS` or `LOAD_ABORT_P95_MS`.

| Variable | Default | Role |
| :--- | :--- | :--- |
| `LOAD_BASE_URL` | required | Target gateway (no default value); `/api/v1` is appended if missing |
| `LOAD_STEPS` | `50,100,200,400,800,1000` | Target rates in req/s |
| `LOAD_STEP_SECONDS` / `LOAD_WARMUP_SECONDS` | `60` / `10` | Measurement duration and warm-up per step |
| `LOAD_WINDOW_SECONDS` | `10` | Measurement window, unit of the automatic stop |
| `LOAD_MODE` | `routes` | `routes`: reference routes; `app`: nativapp reads (`app-v1`) |
| `LOAD_WRITES` | `off` | App mode writes: `off`, `default` or a list of write routes |
| `LOAD_POOL_ACTORS` | `200` | `load.NNNN` accounts opened for writes |
| `LOAD_PROBE_SOCKETS` | `20` | Async probe sockets (0: no probe) |
| `LOAD_PROBE_LOST_AFTER_MS` | `60000` | Delay after which an expected effect counts as lost |
| `LOAD_ABORT_ASYNC_P95_MS` / `LOAD_ABORT_ASYNC_LOST_RATE` | `30000` / `0.02` | Stop thresholds on asynchronous effects |
| `LOAD_ABORT_ERROR_RATE` | `0.05` | Error (or 429) rate that marks a window as failing |
| `LOAD_ABORT_P95_MS` | `2000` | p95 that marks a window as failing |
| `LOAD_ABORT_WINDOWS` | `2` | Consecutive failing windows before the stop |
| `LOAD_MAX_IN_FLIGHT` | `2000` | Client-side in-flight cap, beyond which requests are `dropped` |
| `LOAD_RAMP_UP_SECONDS` | `0` | Linear ramp from 0 to the step rate, before warm-up and outside statistics (0: full rate from the first second) |
| `LOAD_ONSET_SECONDS` | `0` | Reads the first N seconds of the step separately (ramp-up and warm-up included), with a per-second series; 0: disabled |
| `LOAD_ACTORS` | `200` | Existing accounts used (same identities as the main pool, no renaming) |
| `LOAD_MIX` | `events-list:40,posts-list:30,me:20,is-following:10` | Routes and weights. Routes: `events-list`, `events-list-app`, `posts-list`, `me`, `is-following`. `events-list-app` adds the nativapp filters (`excludeBlockedUsers`, `excludeParticipatedByMe`, `excludeCreatedByMe`, `excludeWishedByMe`), which cost paginated calls to ms-social: use it instead of `events-list` for a measurement faithful to the application. In app mode, takes app route names |
| `LOAD_TIMEOUT_MS` | `10000` | Per-request timeout |
| `LOAD_CONFIRM` | `true` | Asks for confirmation on stdin before each step |
| `LOAD_REPORT_PATH` | `load-report.json` | JSON report; a table is printed at the end of the run |

## Deployment

The `Dockerfile` builds a two-stage `node:24-alpine` image that runs as non-root user `1001` (compatible with Pod Security Admission `restricted`). The CI workflow (`.github/workflows/ci.yml`) type-checks, runs the unit tests and compiles on pushes and pull requests to `main`, then publishes `ghcr.io/volontariapp/traffic-simulator`. Kubernetes manifests live in the [deploy](https://github.com/Volontariapp/deploy) repository.

## Project structure

```
src/
  index.ts          simulator daemon entry point
  load.ts           load ramp entry point
  load-admin.ts     load pool setup and cleanup
  actors/           actor pool and deterministic identities
  auth/             token expiry and 401 retry
  clients/          gateway API client, active locations source
  config/           environment configuration
  engines/          Paris live, mass events, local events, reactions, social graph, ambient, real-user follows
  geo/              Paris districts, local areas, reverse geocoding
  load/             load ramp (scheduler, abort policy, report, app mode, fixtures, async probe)
  media/            photo bank and uploader
  schedule/         sleep window
  social/           follow plan
  templates/        event blueprints
test/               unit tests (node:test)
```

## Related repositories

- [api-gateway](https://github.com/Volontariapp/api-gateway): the REST API the simulator drives
- [nativapp](https://github.com/Volontariapp/nativapp): the mobile app whose reads the app mode reproduces
- [ws-service](https://github.com/Volontariapp/ws-service): WebSocket service observed by the async probe
- [deploy](https://github.com/Volontariapp/deploy): Kubernetes manifests
- [Volontariapp organization](https://github.com/Volontariapp)

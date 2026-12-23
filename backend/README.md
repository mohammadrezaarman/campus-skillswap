# Campus SkillSwap backend

Node 22, Express 4, PostgreSQL 16. The API uses JSON under `/api`.
Compose reads the root `.env`. For local Node processes supply the variables
directly, including PGHOST and PGPORT. The production server requires JWT_SECRET.
JWT_EXPIRES_IN accepts seconds or an integer followed by s, m, h, d or w.
Without a development secret, tokens expire on restart. CORS defaults to all
origins in development and is disabled in production unless CORS_ORIGIN is set
to an exact origin (scheme, host and optional port) or an explicit wildcard.

## Isolated integration checks

Run from the repository root with PowerShell and Docker Desktop. The runner
requires local postgres:16-alpine and backend images. Use a backend image with
matching dependencies. Current source and tests are mounted read-only. The
runner never pulls images or starts the Compose stack.

```powershell
./backend/tests/run.ps1 -Image campus-skillswap-backend:latest
./backend/tests/run.ps1 -Image campus-skillswap-backend:latest -Trigger on_first_completed_session
./backend/tests/run.ps1 -Image campus-skillswap-backend:latest -ExpandedPilot
```

Each invocation renders Compose with .env.example, checks backend variables,
then creates a private network namespace with loopback only and a
temporary PostgreSQL data directory in RAM. It runs all four SQL scripts in `db/queries/` and
`npm test` against that instance. The suite starts Express on an ephemeral port
and promotes a freshly registered test account. Seed passwords are unchanged.
The runner stops only its own temporary database. Direct tests reject the
default application database.

## Pilot access

Phase I sections 1 and 3 and Phase II section 1 restrict the pilot to DEU.
`PILOT_ELIGIBLE_INSTITUTION_IDS` defaults to `1` (DEU in the supplied seed).
Use a comma-separated list of positive institution IDs for future expansion.
An empty or malformed list stops startup. The runner's `-ExpandedPilot` switch
tests `1,2` in a disposable container without changing local settings.

- GET /institutions includes a `pilot_eligible` flag for the registration form.
  Registration and admin verification reject an institution outside the list
  with 403. Expanding the list does not enable automatic verification at
  other institutions.
- A pending application at an eligible institution permits login and GET
  /auth/me to check status. Login and /auth/me return `pilot_eligible` for
  the account. Member operations require an active, verified account and at
  least one verified affiliation at a listed institution. Every authenticated
  request checks current membership, including requests with older tokens.
  Accounts with no pending or verified affiliation in scope receive 403.
- Public discovery remains available. New invitations require an active,
  verified pilot inviter. Eligibility is checked again at payout. An
  ineligible inviter's existing referral is
  excluded from qualification without marking it rewarded. No automatic
  catch-up or forfeiture policy is defined. A settlement involving a wallet
  outside the verified scope fails as a unit with 409.

## Request conventions

- POST /auth/register takes full_name, email, password (8+ characters, up to
  72 bytes), institution_id, membership_type (student, academic_staff or
  administrative_staff), optional bio and either inviter_email or inviter_user_id.
- POST /auth/login takes email and password. Send the returned token in
  `Authorization: Bearer <token>`. GET /auth/me includes balance and affiliations.
- POST /listings accepts category_id, title, description, level (beginner,
  intermediate, advanced), session_duration_minutes, total_teaching_hours,
  offered_session_count, teaching_mode (online, hybrid, in_person), optional
  platform, communication_preference, availability_notes and listing_status.
  Use PATCH /listings/:id/status with listing_status to change state.
- POST /listings/:id/requests accepts an optional message. PATCH /requests/:id
  takes request_status (accepted, rejected or withdrawn).
- Poll GET /notifications with a bearer token for the current instructor's
  pending requests. Use `pending_incoming_requests_count` for the badge
  (`pending_request_count` remains available). The `requests`
  page contains request_id, listing_id, title and requested_at in descending
  request ID order. Reading the inbox leaves the count unchanged. Accepted,
  rejected and withdrawn requests disappear, as do requests on removed
  listings. Use GET /requests?role=instructor
  for the full request history. Each request includes `request_used`, which
  stays true after cancellation. No email or read receipts are generated.
- POST /sessions takes listing_id, request_ids, session_type (individual or group),
  scheduled_at (ISO with zone), optional duration_minutes and meeting_details.
  Add a request_id at /sessions/:id/participants before confirmations start.
  POST to /confirm with an empty object, /cancel with an optional reason,
  or /reviews with rating and optional comment under the session URL.
  GET /sessions/:id includes `my_review` for the signed-in learner, or null.
  The instructor can check `cancelled_learner_ids` when adding group participants.
- POST /disputes takes description and optional transaction_id. Admin mutations
  require reason. POST /admin/disputes/:id/review moves an open dispute to
  under_review. POST /admin/disputes/:id/resolve accepts either state, with
  dispute_status (resolved or dismissed)
  and an optional positive adjustment_amount for the opener on resolution.
- GET /admin/actions returns the moderation history to administrators, ordered
  by action_at and action_id descending. Each item includes the actor ID,
  target IDs, action type, reason and timestamp. GET /admin/query-logs is
  the separate SQL audit trail. Use `calls_only=true` to select procedure calls
  before pagination. This works with `user_id` and `success` filters.
- Admin-only GET /admin/users and GET /admin/affiliations return IDs, names
  and workflow fields in descending ID order. Neither returns email or password hashes.
- Listings, notifications, wallet transactions, admin directories and both admin histories accept
  limit (1–100, default 25) and offset (default 0).

## Stored procedures and ratings

The database must contain [04_phase3.sql](../db/init/04_phase3.sql).
`PATCH /requests/:id` calls `respond_to_request` after the application checks
the actor and, for acceptance, verifies both memberships and listing availability.
`POST /sessions/:id/reviews` calls `submit_review` with the authenticated user ID
and configured rating bounds. The query log stores the parameterized `CALL`
for each procedure. The review comment is redacted. Statements executed internally
by PostgreSQL do not generate additional application log entries.
`GET /users/:id` reads `v_instructor_ratings` and returns a count of zero
and a null average for users without teaching listings.

## Credit integrity and SQL logging

Before locking wallets, the credit service checks every transfer in the batch.
Lesson payments require a session, cancellation penalties require a cancellation,
and referral rewards require a referral. Only lessons and penalties debit a
source wallet. Welcome credits and positive admin adjustments have no context.

If an audit insert fails, the server emits a `query_log_write_failed` JSON
record to stderr with the parameterized SQL template, execution timestamp,
actor ID, result and error codes. Parameter values and database error details
are omitted. The application preserves the original statement's outcome and
does not repeat it. GET /health reports `audit_log` as `ok` or `unavailable`
for its own SQL probe. It returns 503 with `query_log: "unavailable"`
if its own database probe succeeds but its audit insert fails. Fallback
records are subject to runtime log retention and are not replayed into PostgreSQL.

## Provisional policy

GET /rules shows active settings. Defaults are in src/config/rules.js and
the root .env.example. Domain matching for Dokuz Eylül University is a demo
shortcut and does not prove mailbox ownership. Production always requires
manual verification. Verification issues 120 credits once.
Referral bonuses default to 30 each on verification. The alternate trigger
rewards the first completed session as instructor or learner.

Each scheduled session reserves one slot and its duration in hours. Completion
keeps that usage and cancellation releases it. A request is used once.
New sessions require a future date. Production allows confirmation only after
the scheduled end. Demo mode permits early confirmation. Draft listings are
visible to the owner and administrators. Inactive listings cannot accept
requests or additional participants. Suspension blocks access and new
enrollment. Existing sessions are preserved. Reinstatement restores access
with an unexpired token.
Group charges round minutes × 0.75, clamped so each pays less than the
duration and the total exceeds it. A learner leaving below the group minimum
cancels the remaining session. With at least two hours' notice cancellation is
free. Otherwise a learner owes the instructor 15 credits, or an instructor owes
each active learner 15 in participant ID order. By default each penalty is
capped at the available balance and zero transfers are omitted. Lessons always
require full payment. The insufficient-funds response rolls back the final
confirmation so it can be retried after funding.

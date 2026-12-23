# Campus SkillSwap database for Phase III

[04_phase3.sql](../db/init/04_phase3.sql) adds three triggers, three reporting views, three cascading foreign keys and two stored procedures. [03_phase3_tests.sql](../db/queries/03_phase3_tests.sql) verifies these objects with isolated test data.

## Database design

The [conceptual ER diagram](ER%20Diagram/ER%20Diagram.svg) shows the 15 business entities and their relationships. A learning request can lead to at most one session enrollment. The [logical schema](Schema/Schema.svg) adds the technical `query_log` table and shows the 29 foreign keys and six unique constraints enforced by PostgreSQL. The log may have no associated user, and deleting a referenced user sets the log's user ID to null while preserving the entry.

The logical crow's-foot markers reflect foreign key nullability and uniqueness. Some conceptual minimums, such as requiring participants when scheduling a session, are enforced by the application. The broader rules for triggers and procedures appear below.

## Setup

For an empty PostgreSQL 16 database, the Compose entrypoint applies the files in `db/init` in order. The first three files still create the domain schema, sample data and query log. The fourth file adds the database objects and replaces three foreign keys in a single transaction. The fifth file adds enrollment uniqueness and category cycle checks.

### Existing volumes

Keep existing data. Back up the database before changing its schema. The following upgrade assumes the schema from `01_schema.sql` and the query log from `03_query_log.sql` already exist and the project directory is mounted by Compose. If the log is missing, apply its script first. Do not rerun the seed on a populated database.

From the repository root, with the database service running, apply missing migrations in order during a quiet period. On a volume already upgraded in Phase III, start with `05_workflow_integrity.sql`.

```sh
docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /docker-entrypoint-initdb.d/04_phase3.sql'
docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /docker-entrypoint-initdb.d/05_workflow_integrity.sql'
```

Confirm each migration ends with `COMMIT` before starting the matching backend. A lock wait longer than five seconds aborts the current migration. Migration 05 also rolls back if existing enrollments are duplicated or categories already form a cycle. Inspect and resolve the conflicting records before retrying. Both migrations preserve history.

After a successful commit, rebuild and start the backend from the same revision.

```sh
docker compose up -d --build --no-deps backend
```

## 4.2 Triggers

| Trigger | When it runs | Expected outcome |
| --- | --- | --- |
| `trg_participant_request` | Before inserting an enrollment or changing its request, session or learner | Reject a pending request, a request from a different learner or listing, and an instructor enrolling in their own lesson. |
| `trg_review_attendance` | Before inserting or updating a review | Only an attended participation in a completed session is eligible. The existing unique constraint allows one review per participant. |
| `trg_credit_context` | Before inserting a credit entry or changing its type, parties or context | Check source and context for all five credit types. A lesson payment must link an attendee's account to the instructor's account for that lesson. |
| `trg_category_ancestry` | After inserting a category or updating its parent | Reject a cycle in the ancestor chain. Migration 05 adds this check. |

The credit service locks wallets, inserts transactions and updates balances. The trigger only validates the ledger entry. It can see attendance before the session changes from scheduled to completed because settlement takes place inside the same transaction.

## 4.3 Views

Use these examples with the fresh demo seed. The automated tests create independent data so later changes to example rows do not invalidate their expectations.

```sql
SELECT instructor_id, review_count, avg_rating
FROM v_instructor_ratings WHERE instructor_id = 2;

SELECT depth, full_path, active_listings
FROM v_category_tree WHERE category_id = 12;

SELECT attended_learners, total_credits_transferred, reviews_submitted
FROM v_completed_sessions WHERE session_id = 4;
```

| View | Result with the fresh demo seed | Interpretation |
| --- | --- | --- |
| `v_instructor_ratings` | 2 reviews, average 4.50 | The public profile reads the rating via this view. A teacher without ratings has a null average. |
| `v_category_tree` | Depth 3, Design > UI/UX Design > Figma Prototyping, 1 active listing | Counts refer to listings directly assigned to the category. The recursion starts at root categories. |
| `v_completed_sessions` | 3 learners, 135 credits, 2 reviews | Sum lesson payments once per session before joining learners and reviews. Each learner pays 45 credits. |

The reporting views include administrative data such as inactive listings. Public listing visibility and pilot restrictions remain in Express. The seed verification script reads all three views.

## 4.4 Data operations

The request workflow reads the relevant records and updates a pending request. A completed lesson permits an eligible learner to insert a review. The examples below exercise these three kinds of operation. Section 4.4 of the [Phase III report](Phase_3_Report.pdf) also shows a rollback-only example covering all four CRUD operations.

## 4.5 Cascading key updates

Correcting a catalog ID should preserve its associations. These three keys use `ON UPDATE CASCADE` and keep the default deletion restriction. No deletion cascades through wallets, payments, reviews or audit records.

| Parent ID changed | Dependent column | Evidence from the isolated test |
| --- | --- | --- |
| `institution.institution_id` | `affiliation.institution_id` | The membership follows the corrected institution ID. |
| `skill_category.category_id` | `skill_category.parent_category_id` | The child remains under the renamed root ID. |
| `skill_category.category_id` | `teaching_listing.category_id` | The listing stays under the same category. |

The automated examples change the fixture ID from -1 to -10 and verify each dependent row separately. A delete of the referenced root fails with SQLSTATE 23503. In a real deployment, renumbering a pilot institution also requires updating any application settings that reference its ID. Routine operations do not change these IDs.

## 4.6 Procedures

The following rehearsal uses fresh seed IDs in an isolated database. The last `NULL` passes the required output slot for each procedure. PostgreSQL returns the changed row as JSON. Rollback restores the data, though generated sequence numbers may advance.

```sql
BEGIN;
SELECT request_status FROM learning_request WHERE request_id = 18;
CALL respond_to_request(18, 2, 'accepted', NULL);
SELECT request_status, responded_at IS NOT NULL AS answered
FROM learning_request WHERE request_id = 18;

SELECT reviews_submitted FROM v_completed_sessions WHERE session_id = 4;
CALL submit_review(4, 6, 4, 'Helpful', NULL);
SELECT reviews_submitted FROM v_completed_sessions WHERE session_id = 4;
ROLLBACK;
```

- Request 18 goes from pending to accepted. The listing owner can accept or reject a pending request. The learner can withdraw it. Row locks serialize concurrent decisions.
- Session 4 goes from two to three reviews. User 6 attended and has no review on the fresh demo seed. The procedure identifies the participant and validates the rating. The default range is 1 through 5. The API passes the active configuration.
- The API authenticates each actor and enforces pilot membership. A direct call from a database administrator supplies the actor ID explicitly. Database access must remain restricted to trusted services and operators.
- The application logs each parameterized `CALL` and its timestamp through the normal database wrapper. Internal trigger statements and manual SQL from the database console do not pass through that wrapper.

## Verification and scope

Use the [isolated project runner](../backend/README.md#isolated-integration-checks) with test images available locally. It runs the seed report, the original negative tests, the new transaction-scoped SQL checks and the Node integration suite. The SQL test uses negative fixture IDs and rolls back its changes. Run it only in a disposable database.

For a quick check after interacting with the API as a member, the administrator can inspect the SQL Query Logs screen or run the following query.

```sql
SELECT sql_text, executed_at, success
FROM query_log
WHERE sql_text LIKE 'CALL respond_to_request(%'
   OR sql_text LIKE 'CALL submit_review(%'
ORDER BY log_id DESC LIMIT 10;
```

Migration 05 enforces one enrollment per request and per learner in a session, including cancelled enrollments. It also prevents category cycles. Rating bounds and whether cancellation penalties may cause a negative balance remain configurable application policies. Direct SQL writes must respect those policies.

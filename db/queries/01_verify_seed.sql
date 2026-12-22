-- ============================================================================
-- Campus SkillSwap | CME 3401 | Seed Verification & Reporting Queries
-- Verifies:
--   1. Core schema structure (15 domain tables, 15 PKs, 28 FKs, 4 UNIQUEs, 12 CHECKs)
--   2. Row counts across all 15 domain tables
--   3. 100% mathematical wallet balance reconciliation (diff = 0 for every user)
--   4. Cross-table business invariants (0 violations)
--   5. Core analytical/reporting views (instructor ratings, category tree, sessions)
-- ============================================================================

\pset pager off

\echo '======================================================================'
\echo '1. SCHEMA STRUCTURAL VERIFICATION (15 DOMAIN TABLES EXCL. query_log)'
\echo '======================================================================'

SELECT
    (SELECT COUNT(*)
     FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_type = 'BASE TABLE'
       AND table_name <> 'query_log') AS domain_tables,
    COUNT(*) FILTER (WHERE c.contype = 'p') AS primary_keys,
    COUNT(*) FILTER (WHERE c.contype = 'f') AS foreign_keys,
    COUNT(*) FILTER (WHERE c.contype = 'u') AS unique_constraints,
    COUNT(*) FILTER (WHERE c.contype = 'c') AS check_constraints,
    EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = 'query_log'
    ) AS query_log_present
FROM pg_constraint c
JOIN pg_namespace n ON n.oid = c.connamespace
JOIN pg_class cl    ON cl.oid = c.conrelid
WHERE n.nspname = 'public'
  AND cl.relname <> 'query_log';

\echo ''
\echo '======================================================================'
\echo '2. ROW COUNTS ACROSS ALL 15 DOMAIN TABLES'
\echo '======================================================================'

SELECT ord, table_name, row_count
FROM (
    SELECT 1  AS ord, 'institution'         AS table_name, COUNT(*) AS row_count FROM institution
    UNION ALL
    SELECT 2  AS ord, 'user_account'        AS table_name, COUNT(*) AS row_count FROM user_account
    UNION ALL
    SELECT 3  AS ord, 'affiliation'         AS table_name, COUNT(*) AS row_count FROM affiliation
    UNION ALL
    SELECT 4  AS ord, 'credit_account'      AS table_name, COUNT(*) AS row_count FROM credit_account
    UNION ALL
    SELECT 5  AS ord, 'skill_category'      AS table_name, COUNT(*) AS row_count FROM skill_category
    UNION ALL
    SELECT 6  AS ord, 'teaching_listing'    AS table_name, COUNT(*) AS row_count FROM teaching_listing
    UNION ALL
    SELECT 7  AS ord, 'learning_request'    AS table_name, COUNT(*) AS row_count FROM learning_request
    UNION ALL
    SELECT 8  AS ord, 'teaching_session'    AS table_name, COUNT(*) AS row_count FROM teaching_session
    UNION ALL
    SELECT 9  AS ord, 'session_participant' AS table_name, COUNT(*) AS row_count FROM session_participant
    UNION ALL
    SELECT 10 AS ord, 'review'              AS table_name, COUNT(*) AS row_count FROM review
    UNION ALL
    SELECT 11 AS ord, 'referral'            AS table_name, COUNT(*) AS row_count FROM referral
    UNION ALL
    SELECT 12 AS ord, 'cancellation'        AS table_name, COUNT(*) AS row_count FROM cancellation
    UNION ALL
    SELECT 13 AS ord, 'credit_transaction'  AS table_name, COUNT(*) AS row_count FROM credit_transaction
    UNION ALL
    SELECT 14 AS ord, 'dispute'             AS table_name, COUNT(*) AS row_count FROM dispute
    UNION ALL
    SELECT 15 AS ord, 'admin_action'        AS table_name, COUNT(*) AS row_count FROM admin_action
) counts
ORDER BY ord;

\echo ''
\echo '======================================================================'
\echo '3. CREDIT ACCOUNT BALANCE RECONCILIATION (EXPECTED: diff = 0 FOR ALL)'
\echo '======================================================================'

WITH incoming AS (
    SELECT destination_account_id AS account_id, SUM(amount) AS total_in
    FROM credit_transaction
    GROUP BY destination_account_id
),
outgoing AS (
    SELECT source_account_id AS account_id, SUM(amount) AS total_out
    FROM credit_transaction
    WHERE source_account_id IS NOT NULL
    GROUP BY source_account_id
)
SELECT
    u.user_id,
    u.full_name,
    u.verification_status,
    u.account_status,
    ca.credit_account_id,
    COALESCE(i.total_in, 0)  AS incoming_credits,
    COALESCE(o.total_out, 0) AS outgoing_credits,
    COALESCE(i.total_in, 0) - COALESCE(o.total_out, 0) AS computed_balance,
    ca.balance               AS stored_balance,
    ca.balance - (COALESCE(i.total_in, 0) - COALESCE(o.total_out, 0)) AS diff
FROM user_account u
JOIN credit_account ca ON ca.user_id = u.user_id
LEFT JOIN incoming i   ON i.account_id = ca.credit_account_id
LEFT JOIN outgoing o   ON o.account_id = ca.credit_account_id
ORDER BY u.user_id;

\echo ''
\echo '======================================================================'
\echo '4. CROSS-TABLE BUSINESS INVARIANT AUDIT (EXPECTED: 0 VIOLATIONS EACH)'
\echo '======================================================================'

SELECT check_name, violation_count
FROM (
    SELECT 'Users without exact 1 credit_account' AS check_name,
           COUNT(*) AS violation_count
    FROM user_account u
    LEFT JOIN credit_account ca ON ca.user_id = u.user_id
    WHERE ca.credit_account_id IS NULL

    UNION ALL
    SELECT 'Negative credit_account balances',
           COUNT(*)
    FROM credit_account
    WHERE balance < 0

    UNION ALL
    SELECT 'Self-enrolled learners (learner = listing instructor)',
           COUNT(*)
    FROM session_participant sp
    JOIN teaching_session ts ON ts.session_id = sp.session_id
    JOIN teaching_listing tl ON tl.listing_id = ts.listing_id
    WHERE sp.learner_user_id = tl.instructor_user_id

    UNION ALL
    SELECT 'Duplicate learner in same session',
           COUNT(*)
    FROM (
        SELECT session_id, learner_user_id
        FROM session_participant
        GROUP BY session_id, learner_user_id
        HAVING COUNT(*) > 1
    ) dup

    UNION ALL
    SELECT 'Participant linked to non-accepted or mismatched request',
           COUNT(*)
    FROM session_participant sp
    JOIN teaching_session ts ON ts.session_id = sp.session_id
    JOIN learning_request lr ON lr.request_id = sp.request_id
    WHERE lr.request_status <> 'accepted'
       OR lr.learner_user_id <> sp.learner_user_id
       OR lr.listing_id <> ts.listing_id

    UNION ALL
    SELECT 'Reviews on non-completed sessions or non-attended participants',
           COUNT(*)
    FROM review r
    JOIN session_participant sp ON sp.participant_id = r.participant_id
    JOIN teaching_session ts    ON ts.session_id = sp.session_id
    WHERE sp.participation_status <> 'attended'
       OR ts.session_status <> 'completed'

    UNION ALL
    SELECT 'Admin actions without exactly 1 target entity',
           COUNT(*)
    FROM admin_action
    WHERE num_nonnulls(target_user_id, target_listing_id, target_dispute_id) <> 1
) audit;

\echo ''
\echo '======================================================================'
\echo '5A. REPORT: INSTRUCTOR RATING SUMMARY'
\echo '======================================================================'

SELECT
    u.user_id AS instructor_id,
    u.full_name AS instructor_name,
    u.account_status,
    COUNT(DISTINCT tl.listing_id) AS total_listings,
    COUNT(DISTINCT ts.session_id) FILTER (WHERE ts.session_status = 'completed') AS completed_sessions,
    COUNT(r.review_id) AS review_count,
    ROUND(AVG(r.rating), 2) AS avg_rating
FROM user_account u
JOIN teaching_listing tl        ON tl.instructor_user_id = u.user_id
LEFT JOIN teaching_session ts   ON ts.listing_id = tl.listing_id
LEFT JOIN session_participant sp ON sp.session_id = ts.session_id
LEFT JOIN review r              ON r.participant_id = sp.participant_id
GROUP BY u.user_id, u.full_name, u.account_status
ORDER BY avg_rating DESC NULLS LAST, review_count DESC;

\echo ''
\echo '======================================================================'
\echo '5B. REPORT: RECURSIVE SKILL CATEGORY HIERARCHY'
\echo '======================================================================'

WITH RECURSIVE category_tree AS (
    SELECT
        sc.category_id,
        sc.parent_category_id,
        sc.name,
        1 AS depth,
        sc.name::TEXT AS full_path
    FROM skill_category sc
    WHERE sc.parent_category_id IS NULL

    UNION ALL

    SELECT
        child.category_id,
        child.parent_category_id,
        child.name,
        ct.depth + 1,
        ct.full_path || ' > ' || child.name
    FROM skill_category child
    JOIN category_tree ct ON ct.category_id = child.parent_category_id
)
SELECT
    ct.category_id,
    ct.depth,
    ct.full_path,
    COUNT(tl.listing_id) AS total_listings,
    COUNT(tl.listing_id) FILTER (WHERE tl.listing_status = 'active') AS active_listings
FROM category_tree ct
LEFT JOIN teaching_listing tl ON tl.category_id = ct.category_id
GROUP BY ct.category_id, ct.depth, ct.full_path
ORDER BY ct.full_path;

\echo ''
\echo '======================================================================'
\echo '5C. REPORT: COMPLETED SESSIONS & CREDIT FLOW SUMMARY'
\echo '======================================================================'

SELECT
    ts.session_id,
    ts.session_type,
    tl.title AS listing_title,
    inst.full_name AS instructor_name,
    ts.duration_minutes,
    COUNT(DISTINCT sp.participant_id) AS attended_learners,
    COALESCE(tx.total_credits_paid, 0) AS total_credits_transferred,
    COUNT(DISTINCT r.review_id) AS reviews_submitted
FROM teaching_session ts
JOIN teaching_listing tl        ON tl.listing_id = ts.listing_id
JOIN user_account inst          ON inst.user_id = tl.instructor_user_id
JOIN session_participant sp     ON sp.session_id = ts.session_id AND sp.participation_status = 'attended'
LEFT JOIN review r              ON r.participant_id = sp.participant_id
LEFT JOIN (
    SELECT session_id, SUM(amount) AS total_credits_paid
    FROM credit_transaction
    WHERE transaction_type = 'LESSON_PAYMENT'
    GROUP BY session_id
) tx ON tx.session_id = ts.session_id
WHERE ts.session_status = 'completed'
GROUP BY ts.session_id, ts.session_type, tl.title, inst.full_name, ts.duration_minutes, tx.total_credits_paid
ORDER BY ts.session_id;

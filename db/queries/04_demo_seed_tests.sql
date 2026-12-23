-- Assertions for a freshly initialized demo database. Run before activating demo logins.
\set ON_ERROR_STOP on

DO $$
DECLARE
    public_listings integer;
    category_families integer;
BEGIN
    WITH RECURSIVE categories AS (
        SELECT category_id, category_id AS root_id
        FROM skill_category WHERE parent_category_id IS NULL
        UNION ALL
        SELECT c.category_id, p.root_id
        FROM skill_category c JOIN categories p ON p.category_id = c.parent_category_id
    )
    SELECT COUNT(*), COUNT(DISTINCT c.root_id) INTO public_listings, category_families
    FROM teaching_listing l
    JOIN user_account u ON u.user_id = l.instructor_user_id
    JOIN categories c USING (category_id)
    WHERE l.listing_status = 'active'
      AND u.account_status = 'active' AND u.verification_status = 'verified'
      AND EXISTS (
        SELECT 1 FROM affiliation a WHERE a.user_id = u.user_id
            AND a.institution_id = 1 AND a.affiliation_status = 'verified'
      );

    IF public_listings <> 6 OR category_families <> 4 THEN
        RAISE EXCEPTION 'Expected six public lessons across four category families';
    END IF;
    RAISE NOTICE 'PASS: six public lessons across four category families';

    IF (SELECT COUNT(*) FROM learning_request r JOIN teaching_listing l USING (listing_id)
        WHERE l.instructor_user_id = 2 AND r.request_status = 'pending') <> 1
       OR NOT EXISTS (
        SELECT 1 FROM learning_request r
        JOIN teaching_listing l USING (listing_id)
        JOIN user_account u ON u.user_id = r.learner_user_id
        JOIN credit_account w ON w.user_id = u.user_id
        JOIN affiliation a ON a.user_id = u.user_id
        WHERE r.request_id = 18 AND r.learner_user_id = 10 AND r.listing_id = 1
          AND r.request_status = 'pending' AND l.listing_status = 'active'
          AND a.institution_id = 1 AND a.affiliation_status = 'verified'
          AND u.account_status = 'active' AND u.verification_status = 'verified'
          AND w.balance >= l.session_duration_minutes AND NOT EXISTS (
            SELECT 1 FROM session_participant p WHERE p.request_id = r.request_id
          )
       ) THEN
        RAISE EXCEPTION 'Expected one funded and actionable incoming request for the demo instructor';
    END IF;
    RAISE NOTICE 'PASS: actionable pending request for live scheduling';

    IF NOT EXISTS (
        SELECT 1 FROM user_account u JOIN credit_account w USING (user_id)
        WHERE u.email = 'ekin@campus-skillswap.test' AND w.balance = 120
          AND NOT EXISTS (SELECT 1 FROM teaching_listing l WHERE l.instructor_user_id = u.user_id)
          AND NOT EXISTS (SELECT 1 FROM learning_request r WHERE r.learner_user_id = u.user_id)
          AND NOT EXISTS (SELECT 1 FROM session_participant p WHERE p.learner_user_id = u.user_id)
          AND (SELECT COUNT(*) FROM credit_transaction t
               WHERE t.destination_account_id = w.credit_account_id OR t.source_account_id = w.credit_account_id) = 1
    ) THEN
        RAISE EXCEPTION 'Expected an empty lesson history and a welcome bonus for Ekin';
    END IF;
    RAISE NOTICE 'PASS: empty lesson history with a valid welcome credit';

    IF NOT EXISTS (SELECT 1 FROM affiliation WHERE affiliation_id = 12 AND affiliation_status = 'pending')
       OR NOT EXISTS (SELECT 1 FROM dispute WHERE dispute_id = 1 AND dispute_status = 'open')
       OR EXISTS (SELECT 1 FROM query_log) THEN
        RAISE EXCEPTION 'Expected pending verification, an open dispute, and a clean SQL log';
    END IF;
    RAISE NOTICE 'PASS: admin queue starts populated and SQL audit table starts empty';

    IF (SELECT COUNT(*) FROM session_participant p
        JOIN affiliation a ON a.user_id = p.learner_user_id
        WHERE p.session_id = 8 AND a.institution_id = 1 AND a.affiliation_status = 'verified') <> 3
       OR NOT EXISTS (
        SELECT 1 FROM session_participant p JOIN teaching_session s USING (session_id)
        WHERE p.session_id = 4 AND p.learner_user_id = 6
          AND p.participation_status = 'attended' AND s.session_status = 'completed'
          AND NOT EXISTS (SELECT 1 FROM review r WHERE r.participant_id = p.participant_id)
       ) THEN
        RAISE EXCEPTION 'Expected a pilot group roster and an eligible unreviewed session';
    END IF;
    RAISE NOTICE 'PASS: group and outstanding review scenarios';

    IF (SELECT COUNT(*) FROM credit_transaction WHERE transaction_type = 'CANCELLATION_PENALTY' AND amount = 15) <> 2
       OR EXISTS (
        SELECT 1 FROM credit_account w
        WHERE w.balance <> COALESCE((SELECT SUM(amount) FROM credit_transaction WHERE destination_account_id = w.credit_account_id), 0)
                         - COALESCE((SELECT SUM(amount) FROM credit_transaction WHERE source_account_id = w.credit_account_id), 0)
       ) THEN
        RAISE EXCEPTION 'Wallet balances or default late penalties do not match the ledger';
    END IF;
    RAISE NOTICE 'PASS: every wallet reconciles and both late penalties use 15 credits';

    IF EXISTS (SELECT 1 FROM user_account WHERE email NOT LIKE '%@campus-skillswap.test'
               OR password_hash <> '!demo-login-disabled') THEN
        RAISE EXCEPTION 'Seeded logins must start disabled and use reserved addresses';
    END IF;
    RAISE NOTICE 'PASS: seed accounts are disabled until explicit activation';
END;
$$;

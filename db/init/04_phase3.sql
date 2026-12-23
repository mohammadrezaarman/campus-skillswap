-- Campus SkillSwap, PostgreSQL 16. Apply after 01..03 on new or existing databases.
-- The whole upgrade succeeds or rolls back. Reapplying it preserves application data.
BEGIN;
SET LOCAL search_path = public, pg_catalog;
SET LOCAL lock_timeout = '5s';

-- Correcting a catalog ID keeps all its dependents attached. No cascading deletes.
ALTER TABLE affiliation
    DROP CONSTRAINT affiliation_institution_id_fkey,
    ADD CONSTRAINT affiliation_institution_id_fkey
        FOREIGN KEY (institution_id) REFERENCES institution(institution_id) ON UPDATE CASCADE;
ALTER TABLE skill_category
    DROP CONSTRAINT skill_category_parent_category_id_fkey,
    ADD CONSTRAINT skill_category_parent_category_id_fkey
        FOREIGN KEY (parent_category_id) REFERENCES skill_category(category_id) ON UPDATE CASCADE;
ALTER TABLE teaching_listing
    DROP CONSTRAINT teaching_listing_category_id_fkey,
    ADD CONSTRAINT teaching_listing_category_id_fkey
        FOREIGN KEY (category_id) REFERENCES skill_category(category_id) ON UPDATE CASCADE;

-- An enrollment needs an accepted request from this learner for this listing.
CREATE OR REPLACE FUNCTION check_participant_request() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    PERFORM 1
    FROM learning_request r
    JOIN teaching_session s ON s.listing_id = r.listing_id
    JOIN teaching_listing l ON l.listing_id = s.listing_id
    WHERE r.request_id = NEW.request_id AND s.session_id = NEW.session_id
      AND r.learner_user_id = NEW.learner_user_id AND r.request_status = 'accepted'
      AND l.instructor_user_id <> NEW.learner_user_id
    FOR SHARE OF r, s, l;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Enrollment must match the learner and listing of an accepted request'
            USING ERRCODE = '23514', CONSTRAINT = 'participant_request_match';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_participant_request
BEFORE INSERT OR UPDATE OF request_id, session_id, learner_user_id ON session_participant
FOR EACH ROW EXECUTE FUNCTION check_participant_request();

-- Review eligibility also holds for writes outside the web application.
CREATE OR REPLACE FUNCTION check_review_attendance() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
    PERFORM 1 FROM session_participant p JOIN teaching_session s USING (session_id)
    WHERE p.participant_id = NEW.participant_id
      AND p.participation_status = 'attended' AND s.session_status = 'completed'
    FOR SHARE OF p, s;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Completed attendance required'
            USING ERRCODE = '23514', CONSTRAINT = 'review_requires_attendance';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_review_attendance
BEFORE INSERT OR UPDATE ON review
FOR EACH ROW EXECUTE FUNCTION check_review_attendance();

-- The base CHECK limits context count to one. Require the right context and
-- source for each payment type. Only the credit service changes balances.
CREATE OR REPLACE FUNCTION check_credit_context() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    has_source boolean := NEW.source_account_id IS NOT NULL;
BEGIN
    IF NOT (CASE
        WHEN NEW.transaction_type = 'LESSON_PAYMENT' THEN has_source AND NEW.session_id IS NOT NULL
        WHEN NEW.transaction_type = 'CANCELLATION_PENALTY' THEN has_source AND NEW.cancellation_id IS NOT NULL
        WHEN NEW.transaction_type = 'REFERRAL_BONUS' THEN NOT has_source AND NEW.referral_id IS NOT NULL
        WHEN NEW.transaction_type IN ('WELCOME_BONUS','ADMIN_ADJUSTMENT') THEN NOT has_source AND
            num_nonnulls(NEW.session_id, NEW.referral_id, NEW.cancellation_id) = 0
        ELSE false
    END) THEN
        RAISE EXCEPTION 'Invalid source or context for credit transaction'
            USING ERRCODE = '23514', CONSTRAINT = 'credit_type_context';
    END IF;

    -- The application records payment just before setting the session to completed.
    -- Self-transfers are handled by the existing distinct-accounts CHECK.
    IF NEW.transaction_type = 'LESSON_PAYMENT' AND NEW.source_account_id <> NEW.destination_account_id THEN
        PERFORM 1 FROM teaching_session s
        JOIN teaching_listing l USING (listing_id)
        JOIN session_participant p USING (session_id)
        JOIN credit_account src ON src.user_id = p.learner_user_id
        JOIN credit_account dst ON dst.user_id = l.instructor_user_id
        WHERE s.session_id = NEW.session_id AND p.participation_status = 'attended'
          AND src.credit_account_id = NEW.source_account_id
          AND dst.credit_account_id = NEW.destination_account_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Lesson payment must go from an attendee to the instructor'
                USING ERRCODE = '23514', CONSTRAINT = 'lesson_payment_parties';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_credit_context
BEFORE INSERT OR UPDATE OF transaction_type, source_account_id, destination_account_id,
    session_id, referral_id, cancellation_id ON credit_transaction
FOR EACH ROW EXECUTE FUNCTION check_credit_context();

-- Reports. Each view has one row per instructor, category or completed lesson.
CREATE OR REPLACE VIEW v_instructor_ratings AS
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
GROUP BY u.user_id, u.full_name, u.account_status;

CREATE OR REPLACE VIEW v_category_tree AS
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
GROUP BY ct.category_id, ct.depth, ct.full_path;

CREATE OR REPLACE VIEW v_completed_sessions AS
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
LEFT JOIN session_participant sp ON sp.session_id = ts.session_id AND sp.participation_status = 'attended'
LEFT JOIN review r              ON r.participant_id = sp.participant_id
LEFT JOIN (
    SELECT session_id, SUM(amount) AS total_credits_paid
    FROM credit_transaction
    WHERE transaction_type = 'LESSON_PAYMENT'
    GROUP BY session_id
) tx ON tx.session_id = ts.session_id
WHERE ts.session_status = 'completed'
GROUP BY ts.session_id, ts.session_type, tl.title, inst.full_name, ts.duration_minutes, tx.total_credits_paid;

-- The caller supplies the authenticated user ID. The API checks pilot membership
-- and locks the listing and member records before acceptance.
CREATE OR REPLACE PROCEDURE respond_to_request(
    IN p_request_id integer, IN p_actor_id integer, IN p_status text, OUT result jsonb
)
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    current_request record;
BEGIN
    IF p_status IS NULL OR p_status NOT IN ('accepted', 'rejected', 'withdrawn') THEN
        RAISE EXCEPTION 'Invalid request decision' USING ERRCODE = '23514';
    END IF;
    -- Match the API's lock order when acceptance competes with rejection.
    SELECT r.learner_user_id, r.request_status, l.instructor_user_id, l.listing_status
    INTO current_request
    FROM teaching_listing l JOIN learning_request r USING (listing_id)
    WHERE r.request_id = p_request_id FOR SHARE OF l FOR UPDATE OF r;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Request not found' USING ERRCODE = 'CS001';
    END IF;
    IF p_actor_id IS DISTINCT FROM (CASE WHEN p_status = 'withdrawn'
        THEN current_request.learner_user_id ELSE current_request.instructor_user_id END) THEN
        RAISE EXCEPTION 'Wrong role' USING ERRCODE = 'CS002';
    END IF;
    IF current_request.request_status <> 'pending' THEN
        RAISE EXCEPTION 'Already answered' USING ERRCODE = 'CS003';
    END IF;
    IF p_status = 'accepted' AND current_request.listing_status <> 'active' THEN
        RAISE EXCEPTION 'Listing inactive' USING ERRCODE = 'CS004';
    END IF;
    UPDATE learning_request r SET request_status = p_status, responded_at = clock_timestamp()
    WHERE r.request_id = p_request_id RETURNING to_jsonb(r) INTO result;
END;
$$;

-- The client cannot specify a participant ID belonging to another learner.
-- The attendance trigger checks completion and the unique key prevents races.
CREATE OR REPLACE PROCEDURE submit_review(
    IN p_session_id integer, IN p_learner_id integer, IN p_rating integer,
    IN p_comment text, OUT result jsonb,
    IN p_min_rating integer DEFAULT 1, IN p_max_rating integer DEFAULT 5
)
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    participant integer;
BEGIN
    SELECT participant_id INTO participant FROM session_participant
    WHERE session_id = p_session_id AND learner_user_id = p_learner_id
      AND participation_status = 'attended' FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Completed attendance required'
            USING ERRCODE = '23514', CONSTRAINT = 'review_requires_attendance';
    END IF;
    IF p_min_rating IS NULL OR p_max_rating IS NULL OR p_min_rating < 1
       OR p_max_rating > 32767 OR p_rating IS NULL OR p_rating NOT BETWEEN p_min_rating AND p_max_rating THEN
        RAISE EXCEPTION 'Rating outside the allowed range' USING ERRCODE = '23514';
    END IF;
    INSERT INTO review AS r (participant_id, rating, comment, created_at)
    VALUES (participant, p_rating, p_comment, CURRENT_TIMESTAMP)
    RETURNING to_jsonb(r) INTO result;
END;
$$;

COMMIT;

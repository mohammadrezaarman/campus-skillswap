-- Run in an isolated test database with psql -v ON_ERROR_STOP=1.
-- Negative fixture IDs keep this independent of the seed. All rows roll back.
-- Sequence increments from review inserts are not transactional.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path = public, pg_catalog;

CREATE FUNCTION pg_temp.verify(ok boolean, label text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
    RAISE NOTICE 'PASS: %', label;
END;
$$;

-- Exercise a failure in its own subtransaction and check its exact reason.
CREATE FUNCTION pg_temp.reject(statement text, expected text, label text, rule text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    actual_rule text;
BEGIN
    BEGIN
        EXECUTE statement;
    EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS actual_rule = CONSTRAINT_NAME;
        IF SQLSTATE <> expected OR (rule IS NOT NULL AND actual_rule IS DISTINCT FROM rule) THEN
            RAISE;
        END IF;
        RAISE NOTICE 'PASS: % (%)', label, SQLSTATE;
        RETURN;
    END;
    RAISE EXCEPTION 'FAIL: % was accepted', label;
END;
$$;

-- Two learners attend the same lesson. A third, pending request must stay out.
INSERT INTO institution VALUES (-1, 'Fixture university', 'university');
INSERT INTO user_account (user_id,full_name,email,password_hash,verification_status,account_status,system_role,created_at)
SELECT n, 'Tester ' || n, 'user' || n || '@phase3.invalid', 'disabled', 'verified', 'active', 'member', NOW()
FROM generate_series(-4,-1) n;
INSERT INTO affiliation VALUES (-1,-1,-1,'student',NOW(),'verified');
INSERT INTO credit_account VALUES (-1,-1,0),(-2,-2,0),(-3,-3,0);
INSERT INTO skill_category (category_id,name,parent_category_id)
VALUES (-1,'Root',NULL),(-2,'Child',-1);
INSERT INTO teaching_listing (listing_id,instructor_user_id,category_id,title,description,level,
    session_duration_minutes,total_teaching_hours,offered_session_count,teaching_mode,listing_status,created_at)
VALUES (-1,-1,-1,'Workshop','Fixture','beginner',60,2,2,'online','active',NOW()),
       (-2,-1,-2,'Private','Fixture','beginner',60,2,2,'online','draft',NOW());
INSERT INTO learning_request (request_id,learner_user_id,listing_id,request_status,requested_at)
VALUES (-1,-2,-1,'pending',NOW()),(-2,-3,-1,'accepted',NOW()),(-3,-4,-1,'pending',NOW()),
       (-4,-4,-2,'pending',NOW());
INSERT INTO teaching_session (session_id,listing_id,session_type,scheduled_at,duration_minutes,session_status)
VALUES (-1,-1,'group',NOW(),60,'scheduled'),(-2,-2,'individual',NOW(),60,'scheduled');

-- §4.5. Each parent key correction must reach its own dependent FK.
UPDATE institution SET institution_id=-10 WHERE institution_id=-1;
SELECT pg_temp.verify((SELECT institution_id=-10 FROM affiliation WHERE affiliation_id=-1),
    'institution -> affiliation');
UPDATE skill_category SET category_id=-10 WHERE category_id=-1;
SELECT pg_temp.verify((SELECT parent_category_id=-10 FROM skill_category WHERE category_id=-2),
    'category -> child category');
SELECT pg_temp.verify((SELECT category_id=-10 FROM teaching_listing WHERE listing_id=-1),
    'category -> teaching listing');
SELECT pg_temp.reject('DELETE FROM skill_category WHERE category_id=-10','23503',
    'deleting a referenced category remains restricted');

-- §4.6. Request authorization and one-way state transitions.
SELECT pg_temp.reject($q$CALL respond_to_request(-1,-2,'accepted',NULL)$q$,'CS002','learner cannot accept');
SELECT pg_temp.reject($q$CALL respond_to_request(-4,-1,'accepted',NULL)$q$,'CS004','inactive listing');
SELECT pg_temp.reject($q$CALL respond_to_request(-99,-1,'accepted',NULL)$q$,'CS001','missing request');
CALL respond_to_request(-1,-1,'accepted',NULL);
SELECT pg_temp.verify((SELECT request_status='accepted' AND responded_at IS NOT NULL
    FROM learning_request WHERE request_id=-1), 'instructor accepts and records time');
SELECT pg_temp.reject($q$CALL respond_to_request(-1,-1,'rejected',NULL)$q$,'CS003','second decision');
CALL respond_to_request(-4,-4,'withdrawn',NULL);
SELECT pg_temp.verify((SELECT request_status='withdrawn' FROM learning_request WHERE request_id=-4),
    'learner can withdraw a pending request');

-- §4.2. Enrollment, attendance and ledger validation.
SELECT pg_temp.reject($q$INSERT INTO session_participant VALUES (-4,-1,-4,-3,'enrolled',NOW(),NULL)$q$,
    '23514','pending request cannot enroll','participant_request_match');
INSERT INTO session_participant VALUES
    (-1,-1,-2,-1,'attended',NOW(),NOW()),(-2,-1,-3,-2,'enrolled',NOW(),NULL);
SELECT pg_temp.reject('UPDATE session_participant SET request_id=-2 WHERE participant_id=-1',
    '23514','wrong learner','participant_request_match');
SELECT pg_temp.reject('UPDATE session_participant SET session_id=-2 WHERE participant_id=-1',
    '23514','wrong listing','participant_request_match');
SELECT pg_temp.reject($q$INSERT INTO review VALUES(-1,-1,5,'early',NOW())$q$,
    '23514','review before completion','review_requires_attendance');
SELECT pg_temp.reject($q$INSERT INTO credit_transaction(transaction_id,destination_account_id,transaction_type,amount,created_at)
    VALUES(-1,-1,'LESSON_PAYMENT',45,NOW())$q$,
    '23514','payment without source and session','credit_type_context');
SELECT pg_temp.reject($q$INSERT INTO credit_transaction(transaction_id,source_account_id,destination_account_id,
    session_id,transaction_type,amount,created_at) VALUES(-1,-1,-2,-1,'LESSON_PAYMENT',45,NOW())$q$,
    '23514','reversed payer and recipient','lesson_payment_parties');

UPDATE teaching_session SET session_status='completed' WHERE session_id=-1;
SELECT pg_temp.reject($q$INSERT INTO review VALUES(-1,-2,5,'absent',NOW())$q$,
    '23514','unattended lesson','review_requires_attendance');
UPDATE session_participant SET participation_status='attended',learner_confirmed_at=NOW() WHERE participant_id=-2;
INSERT INTO credit_transaction (transaction_id,source_account_id,destination_account_id,session_id,
    transaction_type,amount,created_at) VALUES
    (-1,-2,-1,-1,'LESSON_PAYMENT',45,NOW()),(-2,-3,-1,-1,'LESSON_PAYMENT',45,NOW());
SELECT pg_temp.verify((SELECT bool_and(balance=0) FROM credit_account WHERE credit_account_id IN (-1,-2,-3)),
    'trigger validates but never posts a second wallet update');
SELECT pg_temp.reject($q$UPDATE credit_transaction SET transaction_type='WELCOME_BONUS' WHERE transaction_id=-1$q$,
    '23514','wrong context on update','credit_type_context');

-- §4.6. The procedure chooses the participant, the unique key guards concurrent reviews.
SELECT pg_temp.reject('CALL submit_review(-1,-4,5,NULL,NULL)','23514','outsider review','review_requires_attendance');
SELECT pg_temp.reject('CALL submit_review(-1,-2,9,NULL,NULL)','23514','out-of-range rating');
CALL submit_review(-1,-2,5,'Helpful',NULL);
CALL submit_review(-1,-3,4,NULL,NULL);
SELECT pg_temp.reject('CALL submit_review(-1,-2,3,NULL,NULL)','23505','duplicate review');
SELECT pg_temp.verify((SELECT rating=5 AND comment='Helpful' FROM review WHERE participant_id=-1),
    'review saved against the right participant');

-- §4.3. Check aggregation grain, recursive paths and the absence of join multiplication.
SELECT pg_temp.verify((SELECT review_count=2 AND avg_rating=4.50 AND completed_sessions=1 AND total_listings=2
    FROM v_instructor_ratings WHERE instructor_id=-1),'instructor rating 4.50 across two reviews');
SELECT pg_temp.verify((SELECT depth=2 AND full_path='Root > Child' AND total_listings=1 AND active_listings=0
    FROM v_category_tree WHERE category_id=-2),'category path and draft count after key change');
SELECT pg_temp.verify((SELECT attended_learners=2 AND total_credits_transferred=90 AND reviews_submitted=2
    FROM v_completed_sessions WHERE session_id=-1),'two 45-credit transfers total 90');
SELECT pg_temp.verify(NOT EXISTS (SELECT FROM v_completed_sessions WHERE session_id=-2),
    'scheduled session excluded');
ROLLBACK;

-- ============================================================================
-- Campus SkillSwap | CME 3401 | Non-Destructive Negative Constraint Tests
-- Proves that PostgreSQL constraints in 01_schema.sql reject invalid data.
-- Every sub-block traps the exact SQLSTATE exception class; if any invalid
-- statement unexpectedly succeeds, RAISE EXCEPTION aborts immediately so the
-- database is never polluted.
-- ============================================================================

\pset pager off

\echo '======================================================================'
\echo 'RUNNING NON-DESTRUCTIVE DATABASE CONSTRAINT NEGATIVE TESTS'
\echo '======================================================================'

-- Test 1: Listing duration shorter than 30 minutes (listing_min_duration)
DO $$
BEGIN
    BEGIN
        INSERT INTO teaching_listing (
            instructor_user_id, category_id, title, description, level,
            session_duration_minutes, total_teaching_hours, offered_session_count,
            teaching_mode, listing_status, created_at
        )
        VALUES (
            2, 5, 'Invalid 15-Min Micro Listing', 'Should fail min duration check', 'beginner',
            15, 1.00, 4, 'online', 'active', CURRENT_TIMESTAMP
        );
        RAISE EXCEPTION 'FAIL [Test 01]: Listing < 30 minutes was unexpectedly accepted!';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS [Test 01]: Rejected teaching_listing < 30 min (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 2: Session duration shorter than 30 minutes (session_min_duration)
DO $$
BEGIN
    BEGIN
        INSERT INTO teaching_session (
            listing_id, session_type, scheduled_at, duration_minutes, session_status
        )
        VALUES (
            1, 'individual', CURRENT_TIMESTAMP + INTERVAL '2 days', 20, 'scheduled'
        );
        RAISE EXCEPTION 'FAIL [Test 02]: Session < 30 minutes was unexpectedly accepted!';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS [Test 02]: Rejected teaching_session < 30 min (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 3: Zero credit transfer amount (credit_transaction_positive_amount)
DO $$
BEGIN
    BEGIN
        INSERT INTO credit_transaction (
            source_account_id, destination_account_id, session_id,
            transaction_type, amount, created_at
        )
        VALUES (3, 2, 1, 'LESSON_PAYMENT', 0, CURRENT_TIMESTAMP);
        RAISE EXCEPTION 'FAIL [Test 03]: Zero-amount credit_transaction was unexpectedly accepted!';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS [Test 03]: Rejected 0-credit transfer (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 4: Negative credit transfer amount (credit_transaction_positive_amount)
DO $$
BEGIN
    BEGIN
        INSERT INTO credit_transaction (
            source_account_id, destination_account_id, session_id,
            transaction_type, amount, created_at
        )
        VALUES (3, 2, 1, 'LESSON_PAYMENT', -45, CURRENT_TIMESTAMP);
        RAISE EXCEPTION 'FAIL [Test 04]: Negative-amount credit_transaction was unexpectedly accepted!';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS [Test 04]: Rejected negative credit transfer (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 5: Self-referral (referral_no_self_invite)
DO $$
BEGIN
    BEGIN
        INSERT INTO referral (
            inviter_user_id, invitee_user_id, referral_status, created_at
        )
        VALUES (2, 2, 'pending', CURRENT_TIMESTAMP);
        RAISE EXCEPTION 'FAIL [Test 05]: Self-referral (inviter = invitee) was unexpectedly accepted!';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS [Test 05]: Rejected self-referral (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 6: Category self-parenting (category_not_self_parent)
DO $$
BEGIN
    BEGIN
        UPDATE skill_category
        SET parent_category_id = category_id
        WHERE category_id = 1;
        RAISE EXCEPTION 'FAIL [Test 06]: Self-parenting skill_category was unexpectedly accepted!';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS [Test 06]: Rejected category self-parenting (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 7: Self-transfer to same credit_account (credit_transaction_distinct_accounts)
DO $$
BEGIN
    BEGIN
        INSERT INTO credit_transaction (
            source_account_id, destination_account_id, session_id,
            transaction_type, amount, created_at
        )
        VALUES (2, 2, 1, 'LESSON_PAYMENT', 60, CURRENT_TIMESTAMP);
        RAISE EXCEPTION 'FAIL [Test 07]: Self-transfer between identical credit accounts was unexpectedly accepted!';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS [Test 07]: Rejected same-wallet credit transfer (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 8: Multiple non-null contexts in credit_transaction (credit_transaction_single_context)
DO $$
BEGIN
    BEGIN
        INSERT INTO credit_transaction (
            source_account_id, destination_account_id,
            session_id, referral_id, cancellation_id,
            transaction_type, amount, created_at
        )
        VALUES (3, 2, 1, 1, NULL, 'LESSON_PAYMENT', 60, CURRENT_TIMESTAMP);
        RAISE EXCEPTION 'FAIL [Test 08]: Multi-context credit_transaction (session_id + referral_id) was unexpectedly accepted!';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS [Test 08]: Rejected multiple contexts in credit_transaction (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 9: Second review for the same session_participant (UNIQUE participant_id)
DO $$
BEGIN
    BEGIN
        INSERT INTO review (participant_id, rating, comment, created_at)
        VALUES (1, 5, 'Duplicate review attempt on participant 1', CURRENT_TIMESTAMP);
        RAISE EXCEPTION 'FAIL [Test 09]: Duplicate review for same participant_id was unexpectedly accepted!';
    EXCEPTION
        WHEN unique_violation THEN
            RAISE NOTICE 'PASS [Test 09]: Rejected duplicate review on same participant_id (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 10: Second credit_account wallet for the same user (UNIQUE user_id)
DO $$
BEGIN
    BEGIN
        INSERT INTO credit_account (user_id, balance)
        VALUES (2, 100);
        RAISE EXCEPTION 'FAIL [Test 10]: Second credit_account for same user_id was unexpectedly accepted!';
    EXCEPTION
        WHEN unique_violation THEN
            RAISE NOTICE 'PASS [Test 10]: Rejected second credit_account for same user_id (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 11: Invalid Foreign Key reference (non-existent instructor_user_id)
DO $$
BEGIN
    BEGIN
        INSERT INTO teaching_listing (
            instructor_user_id, category_id, title, description, level,
            session_duration_minutes, total_teaching_hours, offered_session_count,
            teaching_mode, listing_status, created_at
        )
        VALUES (
            99999, 5, 'Orphaned Instructor Listing', 'Should fail FK check', 'beginner',
            60, 2.00, 2, 'online', 'active', CURRENT_TIMESTAMP
        );
        RAISE EXCEPTION 'FAIL [Test 11]: Invalid Foreign Key instructor_user_id=99999 was unexpectedly accepted!';
    EXCEPTION
        WHEN foreign_key_violation THEN
            RAISE NOTICE 'PASS [Test 11]: Rejected invalid Foreign Key reference (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 12: Duplicate user email (UNIQUE email)
DO $$
BEGIN
    BEGIN
        INSERT INTO user_account (
            full_name, email, password_hash,
            verification_status, account_status, system_role, created_at
        )
        VALUES (
            'Clone User', (SELECT email FROM user_account WHERE user_id = 2),
            '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
            'verified', 'active', 'member', CURRENT_TIMESTAMP
        );
        RAISE EXCEPTION 'FAIL [Test 12]: Duplicate user_account.email was unexpectedly accepted!';
    EXCEPTION
        WHEN unique_violation THEN
            RAISE NOTICE 'PASS [Test 12]: Rejected duplicate user_account.email (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 13: Duplicate invitee in referral (UNIQUE invitee_user_id)
DO $$
BEGIN
    BEGIN
        INSERT INTO referral (inviter_user_id, invitee_user_id, referral_status, created_at)
        VALUES (3, 6, 'pending', CURRENT_TIMESTAMP);
        RAISE EXCEPTION 'FAIL [Test 13]: Duplicate referral.invitee_user_id was unexpectedly accepted!';
    EXCEPTION
        WHEN unique_violation THEN
            RAISE NOTICE 'PASS [Test 13]: Rejected duplicate referral for already-invited user (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

-- Test 14: Invalid timestamp ordering (responded_at < requested_at)
DO $$
BEGIN
    BEGIN
        INSERT INTO learning_request (
            learner_user_id, listing_id, request_status, requested_at, responded_at
        )
        VALUES (
            3, 1, 'accepted',
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP - INTERVAL '2 hours'
        );
        RAISE EXCEPTION 'FAIL [Test 14]: learning_request with responded_at < requested_at was unexpectedly accepted!';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS [Test 14]: Rejected responded_at < requested_at (SQLSTATE % - %)', SQLSTATE, SQLERRM;
    END;
END $$;

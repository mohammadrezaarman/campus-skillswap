-- ============================================================================
-- Campus SkillSwap — Sample Seed Data (Development / Smoke Test Only)
-- Matches canonical singular table & column names in 01_schema.sql
-- ============================================================================

BEGIN;

-- 1. Institution
INSERT INTO institution (name, institution_type)
VALUES ('Dokuz Eylül University', 'university');

-- 2. UserAccount (1 admin, 2 verified members)
INSERT INTO user_account (
    full_name, email, password_hash,
    verification_status, account_status, system_role, bio, created_at
)
VALUES
    ('System Admin', 'admin@deu.edu.tr', '$2b$10$placeholderhashadmin000000000000000000000000000000000', 'verified', 'active', 'admin', 'Platform administrator', CURRENT_TIMESTAMP - INTERVAL '10 days'),
    ('Ayşe Yılmaz', 'ayse.yilmaz@ogr.deu.edu.tr', '$2b$10$placeholderhashayse0000000000000000000000000000000000', 'verified', 'active', 'member', 'Computer Engineering student teaching Python and SQL.', CURRENT_TIMESTAMP - INTERVAL '7 days'),
    ('Mehmet Demir', 'mehmet.demir@ogr.deu.edu.tr', '$2b$10$placeholderhashmehmet00000000000000000000000000000000', 'verified', 'active', 'member', 'Mechanical Engineering student interested in programming.', CURRENT_TIMESTAMP - INTERVAL '6 days');

-- 3. Affiliation
INSERT INTO affiliation (user_id, institution_id, membership_type, verified_at, affiliation_status)
VALUES
    (1, 1, 'administrative_staff', CURRENT_TIMESTAMP - INTERVAL '10 days', 'verified'),
    (2, 1, 'student', CURRENT_TIMESTAMP - INTERVAL '7 days', 'verified'),
    (3, 1, 'student', CURRENT_TIMESTAMP - INTERVAL '6 days', 'verified');

-- 4. CreditAccount (Illustrative balances: Ayşe 120 + 60 = 180, Mehmet 120 - 60 = 60)
INSERT INTO credit_account (user_id, balance)
VALUES
    (1, 0),
    (2, 180),
    (3, 60);

-- 5. SkillCategory (Parent + Child)
INSERT INTO skill_category (parent_category_id, name, description)
VALUES
    (NULL, 'Programming', 'Software development and coding skills'),
    (NULL, 'Foreign Languages', 'Speaking, grammar, and exam preparation');

INSERT INTO skill_category (parent_category_id, name, description)
VALUES
    (1, 'Python', 'Python fundamentals, scripting, and data analysis');

-- 6. TeachingListing
INSERT INTO teaching_listing (
    instructor_user_id, category_id, title, description, level,
    session_duration_minutes, total_teaching_hours, offered_session_count,
    teaching_mode, platform, communication_preference, availability_notes,
    listing_status, created_at
)
VALUES (
    2, 3,
    'Python Fundamentals for Beginners',
    'Hands-on introduction to variables, loops, functions, and basic data structures.',
    'beginner',
    60, 10.00, 10,
    'online', 'Google Meet', 'University email', 'Weekday evenings after 18:00',
    'active', CURRENT_TIMESTAMP - INTERVAL '5 days'
);

-- 7. LearningRequest
INSERT INTO learning_request (
    learner_user_id, listing_id, request_status, message, requested_at, responded_at
)
VALUES (
    3, 1, 'accepted',
    'Hi! I would like to learn Python basics for my engineering homework.',
    CURRENT_TIMESTAMP - INTERVAL '3 days',
    CURRENT_TIMESTAMP - INTERVAL '2 days'
);

-- 8. TeachingSession
INSERT INTO teaching_session (
    listing_id, session_type, scheduled_at, duration_minutes,
    session_status, meeting_details, instructor_confirmed_at
)
VALUES (
    1, 'individual',
    CURRENT_TIMESTAMP - INTERVAL '1 day',
    60, 'completed',
    'https://meet.google.com/sample-skillswap-room',
    CURRENT_TIMESTAMP - INTERVAL '22 hours'
);

-- 9. SessionParticipant
INSERT INTO session_participant (
    session_id, learner_user_id, request_id,
    participation_status, joined_at, learner_confirmed_at
)
VALUES (
    1, 3, 1,
    'attended',
    CURRENT_TIMESTAMP - INTERVAL '2 days',
    CURRENT_TIMESTAMP - INTERVAL '22 hours'
);

-- 10. Review
INSERT INTO review (participant_id, rating, comment, created_at)
VALUES (
    1, 5, 'Very clear explanations and practical examples!',
    CURRENT_TIMESTAMP - INTERVAL '21 hours'
);

-- 11. CreditTransaction
INSERT INTO credit_transaction (
    source_account_id, destination_account_id,
    session_id, referral_id, cancellation_id,
    transaction_type, amount, created_at
)
VALUES
    (NULL, 2, NULL, NULL, NULL, 'WELCOME_BONUS', 120, CURRENT_TIMESTAMP - INTERVAL '7 days'),
    (NULL, 3, NULL, NULL, NULL, 'WELCOME_BONUS', 120, CURRENT_TIMESTAMP - INTERVAL '6 days'),
    (3,    2, 1,    NULL, NULL, 'LESSON_PAYMENT', 60, CURRENT_TIMESTAMP - INTERVAL '22 hours');

COMMIT;

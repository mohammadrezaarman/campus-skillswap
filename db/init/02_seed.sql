-- ============================================================================
-- Campus SkillSwap | CME 3401 | Demonstration Seed Data
-- Single atomic transaction populating all 15 domain tables in strict FK order.
-- Wallet balances are derived from credit_transaction before commit.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. institution (2 rows: DEU pilot + Ege multi-institution expansion)
-- ============================================================================
INSERT INTO institution (institution_id, name, institution_type)
VALUES
    (1, 'Dokuz Eylül University', 'university'),
    (2, 'Ege University', 'university');

-- ============================================================================
-- 2. user_account (13 rows: admin, students, academic_staff, administrative_staff,
--    pending verification user, suspended user, multi-affiliation academic)
--    Seeded accounts use reserved addresses and cannot sign in until activated.
-- ============================================================================
INSERT INTO user_account (
    user_id, full_name, email, password_hash,
    verification_status, account_status, system_role, bio, created_at
)
VALUES
    (1,  'Selim Kaya',            'admin@campus-skillswap.test',    '!demo-login-disabled', 'verified', 'active',    'admin',  'Campus SkillSwap platform administrator at DEU Rectorate IT.',                         CURRENT_TIMESTAMP - INTERVAL '30 days'),
    (2,  'Ayşe Yılmaz',           'ayse@campus-skillswap.test',     '!demo-login-disabled', 'verified', 'active',    'member', 'Senior Computer Engineering student teaching Python and PostgreSQL; learning English.', CURRENT_TIMESTAMP - INTERVAL '25 days'),
    (3,  'Mehmet Demir',          'mehmet@campus-skillswap.test',   '!demo-login-disabled', 'verified', 'active',    'member', 'Mechanical Engineering student learning Python scripting for simulation labs.',         CURRENT_TIMESTAMP - INTERVAL '25 days'),
    (4,  'Dr. Elif Karahan',      'elif@campus-skillswap.test',     '!demo-login-disabled', 'verified', 'active',    'member', 'Lecturer in Foreign Languages at DEU and visiting researcher at Ege University.',      CURRENT_TIMESTAMP - INTERVAL '25 days'),
    (5,  'Caner Özkan',           'caner@campus-skillswap.test',    '!demo-login-disabled', 'verified', 'active',    'member', 'DEU Library administrative specialist; amateur acoustic guitarist for 8 years.',       CURRENT_TIMESTAMP - INTERVAL '25 days'),
    (6,  'Zeynep Aydın',          'zeynep@campus-skillswap.test',   '!demo-login-disabled', 'verified', 'active',    'member', 'Fine Arts & Design student focusing on UI/UX systems and interactive Figma flows.',    CURRENT_TIMESTAMP - INTERVAL '20 days'),
    (7,  'Burak Şahin',           'burak@campus-skillswap.test',    '!demo-login-disabled', 'verified', 'active',    'member', 'Industrial Engineering junior interested in data analytics and English speaking.',     CURRENT_TIMESTAMP - INTERVAL '17 days'),
    (8,  'Deniz Arslan',          'deniz@campus-skillswap.test',    '!demo-login-disabled', 'verified', 'active',    'member', 'Ege University Computer Engineering student specializing in web development.',         CURRENT_TIMESTAMP - INTERVAL '22 days'),
    (9,  'Prof. Dr. Hakan Çelik', 'hakan@campus-skillswap.test',    '!demo-login-disabled', 'verified', 'active',    'member', 'Professor of Econometrics exploring PostgreSQL query tuning for research datasets.',   CURRENT_TIMESTAMP - INTERVAL '22 days'),
    (10, 'Selin Yıldız',          'selin@campus-skillswap.test',    '!demo-login-disabled', 'verified', 'active',    'member', 'Architecture sophomore learning acoustic guitar and introductory programming.',         CURRENT_TIMESTAMP - INTERVAL '22 days'),
    (11, 'Emre Koç',              'emre@campus-skillswap.test',     '!demo-login-disabled', 'pending',  'active',    'member', NULL,                                                                                   CURRENT_TIMESTAMP - INTERVAL '2 days'),
    (12, 'Tolga Vural',           'tolga@campus-skillswap.test',    '!demo-login-disabled', 'verified', 'suspended', 'member', 'Demo account used to illustrate a previous moderation action.',     CURRENT_TIMESTAMP - INTERVAL '22 days'),
    (13, 'Ekin Arı',             'ekin@campus-skillswap.test',     '!demo-login-disabled', 'verified', 'active', 'member',
        'New member exploring lessons.', CURRENT_TIMESTAMP - INTERVAL '1 day');

-- ============================================================================
-- 3. affiliation (14 rows: includes multi-affiliation for user 4 across DEU & Ege,
--    and pending affiliation with verified_at = NULL for user 11)
-- ============================================================================
INSERT INTO affiliation (
    affiliation_id, user_id, institution_id,
    membership_type, verified_at, affiliation_status
)
VALUES
    (1,  1,  1, 'administrative_staff', CURRENT_TIMESTAMP - INTERVAL '30 days', 'verified'),
    (2,  2,  1, 'student',              CURRENT_TIMESTAMP - INTERVAL '25 days', 'verified'),
    (3,  3,  1, 'student',              CURRENT_TIMESTAMP - INTERVAL '25 days', 'verified'),
    (4,  4,  1, 'academic_staff',       CURRENT_TIMESTAMP - INTERVAL '25 days', 'verified'),
    (5,  4,  2, 'academic_staff',       CURRENT_TIMESTAMP - INTERVAL '24 days', 'verified'),
    (6,  5,  1, 'administrative_staff', CURRENT_TIMESTAMP - INTERVAL '25 days', 'verified'),
    (7,  6,  1, 'student',              CURRENT_TIMESTAMP - INTERVAL '19 days', 'verified'),
    (8,  7,  1, 'student',              CURRENT_TIMESTAMP - INTERVAL '16 days', 'verified'),
    (9,  8,  2, 'student',              CURRENT_TIMESTAMP - INTERVAL '22 days', 'verified'),
    (10, 9,  1, 'academic_staff',       CURRENT_TIMESTAMP - INTERVAL '22 days', 'verified'),
    (11, 10, 1, 'student',              CURRENT_TIMESTAMP - INTERVAL '22 days', 'verified'),
    (12, 11, 1, 'student',              NULL,                                   'pending'),
    (13, 12, 1, 'student',              CURRENT_TIMESTAMP - INTERVAL '22 days', 'verified'),
    (14, 13, 1, 'student',              CURRENT_TIMESTAMP - INTERVAL '1 day',   'verified');

-- ============================================================================
-- 4. credit_account (one wallet per user; funded by the ledger below)
-- ============================================================================
INSERT INTO credit_account (credit_account_id, user_id, balance)
SELECT user_id, user_id, 0 FROM user_account ORDER BY user_id;

-- ============================================================================
-- 5. skill_category (12 rows: 3-level parent/child hierarchy)
-- ============================================================================
INSERT INTO skill_category (category_id, parent_category_id, name, description)
VALUES
    (1,  NULL, 'Programming',       'Software engineering, scripting, databases, and web technologies'),
    (2,  NULL, 'Foreign Languages', 'Conversation practice, academic writing, and language proficiency'),
    (3,  NULL, 'Music',             'Instrumental performance, music theory, and ear training'),
    (4,  NULL, 'Design',            'Digital product design, visual communication, and prototyping'),
    (5,  1,    'Python',            'Python programming fundamentals, automation, and data processing'),
    (6,  1,    'PostgreSQL',        'Relational modeling, SQL query tuning, indexing, and transactions'),
    (7,  1,    'Web Development',   'Modern frontend and backend web application development'),
    (8,  2,    'English Speaking',  'Fluency-focused English conversation and pronunciation workshops'),
    (9,  2,    'Academic Writing',  'Research paper structuring, citations, and technical English'),
    (10, 3,    'Acoustic Guitar',   'Chord progressions, strumming patterns, and fingerstyle basics'),
    (11, 4,    'UI/UX Design',      'User research, wireframing, usability heuristics, and design systems'),
    (12, 11,   'Figma Prototyping', 'Interactive component libraries, auto-layout, and clickable prototypes');

-- ============================================================================
-- 6. teaching_listing (10 rows: covers active, paused, completed, draft, removed;
--    beginner/intermediate/advanced; online/in_person/hybrid; 30/60/90 min;
--    reusable listings generating multiple sessions)
-- ============================================================================
INSERT INTO teaching_listing (
    listing_id, instructor_user_id, category_id, title, description, level,
    session_duration_minutes, total_teaching_hours, offered_session_count,
    teaching_mode, platform, communication_preference, availability_notes,
    listing_status, created_at
)
VALUES
    (1, 2,  5,  'Python Fundamentals for Engineers',
        'Hands-on problem solving with variables, control flow, functions, and collections.',
        'beginner',     60, 10.00, 10, 'online',    'Google Meet',                    'University email',        'Weekday evenings 18:30-21:00',                      'active',    CURRENT_TIMESTAMP - INTERVAL '15 days'),
    (2, 4,  8,  'Upper-Intermediate English Speaking Club',
        'Interactive speaking sessions on technology, campus life, and academic presentations.',
        'intermediate', 60, 12.00, 12, 'online',    'Zoom',                           'Platform messages',       'Tuesdays and Thursdays 17:00-20:00',                'active',    CURRENT_TIMESTAMP - INTERVAL '15 days'),
    (3, 2,  6,  'Advanced PostgreSQL & Query Optimization',
        'Deep dive into relational integrity, indexing strategies, EXPLAIN ANALYZE, and MVCC.',
        'advanced',     90, 9.00,  6,  'hybrid',    'Google Meet / DEU CSE Lab B-204','University email',        'Fridays 14:00-17:30',                               'active',    CURRENT_TIMESTAMP - INTERVAL '14 days'),
    (4, 5,  10, 'Acoustic Guitar Basics on Campus',
        'Practice essential open chords, rhythm patterns, and simple songs face to face.',
        'beginner',     30, 5.00,  10, 'in_person', NULL,                             'University email',        'Wednesday lunch breaks at Tınaztepe Student Center','paused',    CURRENT_TIMESTAMP - INTERVAL '14 days'),
    (5, 6,  12, 'Interactive Figma Prototyping Crash Course',
        'One-on-one walkthrough of Figma auto-layout, component variants, and interactive flows.',
        'intermediate', 60, 1.00,  1,  'online',    'Google Meet',                    'University email',        'Saturday afternoon single-slot workshop',           'completed', CURRENT_TIMESTAMP - INTERVAL '13 days'),
    (6, 8,  7,  'Full-Stack Web Development with React & Node.js',
        'Building RESTful APIs and single-page applications from scratch.',
        'intermediate', 90, 6.00,  4,  'online',    'Discord',                        'University email',        'Syllabus draft being finalized for next month',     'draft',     CURRENT_TIMESTAMP - INTERVAL '4 days'),
    (7, 12, 5,  'Python Assignment Help (Archived)',
        'Historical listing removed after a moderation review.',
        'advanced',     30, 2.00,  4,  'online',    NULL,                             NULL,                      NULL,     'removed',   CURRENT_TIMESTAMP - INTERVAL '13 days'),
    (8, 6, 12, 'Build a Figma component library',
        'Create reusable components and variants for a campus app.',
        'intermediate', 45, 3.00, 4, 'hybrid', 'Campus design studio', 'University email',
        'Weekday afternoons', 'active', CURRENT_TIMESTAMP - INTERVAL '3 days'),
    (9, 5, 10, 'Fingerstyle guitar practice',
        'Practice alternating bass and a short melody. Bring an acoustic guitar.',
        'intermediate', 30, 2.00, 4, 'in_person', 'Tınaztepe Student Center', 'University email',
        'Wednesday lunch breaks', 'active', CURRENT_TIMESTAMP - INTERVAL '3 days'),
    (10, 4, 9, 'Writing a research abstract',
        'Draft a concise abstract with a clear objective, method, and result.',
        'beginner', 45, 3.00, 4, 'online', 'University video call', 'University email',
        'Thursday afternoons', 'active', CURRENT_TIMESTAMP - INTERVAL '2 days');

-- ============================================================================
-- 7. learning_request (19 rows: accepted, pending, rejected, withdrawn;
--    responded_at IS NULL OR responded_at >= requested_at; no self-requests)
-- ============================================================================
INSERT INTO learning_request (
    request_id, learner_user_id, listing_id,
    request_status, message, requested_at, responded_at
)
VALUES
    -- Accepted requests leading to session_participant rows (1..16)
    (1,  3,  1, 'accepted',  'Hi Ayşe! I need Python basics for my mechanical simulation coursework.',      CURRENT_TIMESTAMP - INTERVAL '12 days',  CURRENT_TIMESTAMP - INTERVAL '11 days'),
    (2,  9,  3, 'accepted',  'Looking forward to discussing PostgreSQL indexing on large panel datasets.',  CURRENT_TIMESTAMP - INTERVAL '11 days',  CURRENT_TIMESTAMP - INTERVAL '10 days'),
    (3,  10, 4, 'accepted',  'I bought an acoustic guitar last month and want to learn clean chord shifts.',CURRENT_TIMESTAMP - INTERVAL '11 days',  CURRENT_TIMESTAMP - INTERVAL '10 days'),
    (4,  2,  2, 'accepted',  'Would love to join the group English speaking session to prepare for Erasmus.',CURRENT_TIMESTAMP - INTERVAL '10 days',  CURRENT_TIMESTAMP - INTERVAL '9 days'),
    (5,  5,  2, 'accepted',  'Joining the group speaking workshop to practice international library terms.', CURRENT_TIMESTAMP - INTERVAL '10 days',  CURRENT_TIMESTAMP - INTERVAL '9 days'),
    (6,  6,  2, 'accepted',  'Excited to practice design portfolio presentations in English with the group.',CURRENT_TIMESTAMP - INTERVAL '10 days',  CURRENT_TIMESTAMP - INTERVAL '9 days'),
    (7,  8,  5, 'accepted',  'Want to learn Figma auto-layout before building our frontend components.',    CURRENT_TIMESTAMP - INTERVAL '10 days',  CURRENT_TIMESTAMP - INTERVAL '9 days'),
    (8,  7,  7, 'accepted',  'Hoping for a quick 30-minute review of Python recursion concepts.',           CURRENT_TIMESTAMP - INTERVAL '12 days',  CURRENT_TIMESTAMP - INTERVAL '11 days'),
    (9,  4,  1, 'accepted',  'I would like an introductory Python session for corpus text processing.',     CURRENT_TIMESTAMP - INTERVAL '3 days',   CURRENT_TIMESTAMP - INTERVAL '2 days'),
    (10, 7,  2, 'accepted',  'Signing up for next week''s group English speaking club.',                    CURRENT_TIMESTAMP - INTERVAL '3 days',   CURRENT_TIMESTAMP - INTERVAL '2 days'),
    (11, 6,  2, 'accepted',  'Practicing technical English for a design portfolio presentation.',         CURRENT_TIMESTAMP - INTERVAL '3 days',   CURRENT_TIMESTAMP - INTERVAL '2 days'),
    (12, 10, 2, 'accepted',  'Count me in for the upcoming group conversation session!',                    CURRENT_TIMESTAMP - INTERVAL '3 days',   CURRENT_TIMESTAMP - INTERVAL '2 days'),
    (13, 7,  1, 'accepted',  'Requesting an individual Python fundamentals slot.',                          CURRENT_TIMESTAMP - INTERVAL '9 days',   CURRENT_TIMESTAMP - INTERVAL '8 days'),
    (14, 3,  2, 'accepted',  'Requesting a one-to-one English speaking practice slot.',                     CURRENT_TIMESTAMP - INTERVAL '8 days',   CURRENT_TIMESTAMP - INTERVAL '7 days'),
    (15, 6,  3, 'accepted',  'Interested in learning database schema best practices for my design app.',    CURRENT_TIMESTAMP - INTERVAL '7 days',   CURRENT_TIMESTAMP - INTERVAL '6 days'),
    (16, 10, 1, 'accepted',  'Requesting a beginner Python session for parametric design scripting.',       CURRENT_TIMESTAMP - INTERVAL '5 days',   CURRENT_TIMESTAMP - INTERVAL '4 days'),
    -- Selin's pending request starts the live acceptance and scheduling walkthrough.
    (18, 10, 1, 'pending',   'Can we practice Python loops with a design example?',       CURRENT_TIMESTAMP - INTERVAL '12 hours', NULL),
    (19, 12, 2, 'rejected',  'Put me in tonight''s speaking session immediately.',                          CURRENT_TIMESTAMP - INTERVAL '11 days',  CURRENT_TIMESTAMP - INTERVAL '10 days'),
    (20, 9,  4, 'withdrawn', 'Withdrawing request due to a faculty board meeting on Wednesdays.',           CURRENT_TIMESTAMP - INTERVAL '9 days',   NULL);

-- ============================================================================
-- 8. teaching_session (12 rows: completed individual & group, scheduled future
--    individual & group, free & late cancelled, and disputed session)
-- ============================================================================
INSERT INTO teaching_session (
    session_id, listing_id, session_type, scheduled_at,
    duration_minutes, session_status, meeting_details, instructor_confirmed_at
)
VALUES
    -- Completed sessions (1..6)
    (1,  1, 'individual', CURRENT_TIMESTAMP - INTERVAL '9 days',  60, 'completed', 'Demo video call',                 CURRENT_TIMESTAMP - INTERVAL '9 days'  + INTERVAL '2 hours'),
    (2,  3, 'individual', CURRENT_TIMESTAMP - INTERVAL '8 days',  90, 'completed', 'DEU CSE Lab B-204 or demo video call', CURRENT_TIMESTAMP - INTERVAL '8 days'  + INTERVAL '2 hours'),
    (3,  4, 'individual', CURRENT_TIMESTAMP - INTERVAL '8 days',  30, 'completed', 'Tınaztepe Student Center Music Corner',              CURRENT_TIMESTAMP - INTERVAL '8 days'  + INTERVAL '1 hour'),
    (4,  2, 'group',      CURRENT_TIMESTAMP - INTERVAL '7 days',  60, 'completed', 'Demo video call',                      CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    (5,  5, 'individual', CURRENT_TIMESTAMP - INTERVAL '7 days',  60, 'completed', 'Demo video call',              CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    (6,  7, 'individual', CURRENT_TIMESTAMP - INTERVAL '10 days', 30, 'completed', 'Demo video call',                CURRENT_TIMESTAMP - INTERVAL '10 days' + INTERVAL '1 hour'),
    -- Scheduled future sessions (7..8)
    (7,  1, 'individual', CURRENT_TIMESTAMP + INTERVAL '3 days',  60, 'scheduled', 'Demo video call',                 NULL),
    (8,  2, 'group',      CURRENT_TIMESTAMP + INTERVAL '5 days',  60, 'scheduled', 'Demo video call',                      NULL),
    -- Cancelled sessions (9..11: free, learner late penalty, instructor late penalty)
    (9,  1, 'individual', CURRENT_TIMESTAMP - INTERVAL '6 days',  60, 'cancelled', 'Demo video call',                 NULL),
    (10, 2, 'individual', CURRENT_TIMESTAMP - INTERVAL '5 days',  60, 'cancelled', 'Demo video call',                      NULL),
    (11, 3, 'individual', CURRENT_TIMESTAMP - INTERVAL '4 days',  90, 'cancelled', 'Demo video call',                 NULL),
    -- Disputed session (12)
    (12, 1, 'individual', CURRENT_TIMESTAMP - INTERVAL '2 days',  60, 'disputed',  'Demo video call',                 CURRENT_TIMESTAMP - INTERVAL '2 days'  + INTERVAL '1 hour');

-- ============================================================================
-- 9. session_participant (16 rows: each linked to a valid accepted learning_request,
--    distinct (session_id, learner_user_id), no self-attendance)
-- ============================================================================
INSERT INTO session_participant (
    participant_id, session_id, learner_user_id, request_id,
    participation_status, joined_at, learner_confirmed_at
)
VALUES
    -- S1 completed individual (60m)
    (1,  1,  3,  1,  'attended',  CURRENT_TIMESTAMP - INTERVAL '11 days', CURRENT_TIMESTAMP - INTERVAL '9 days'  + INTERVAL '2 hours'),
    -- S2 completed individual (90m)
    (2,  2,  9,  2,  'attended',  CURRENT_TIMESTAMP - INTERVAL '10 days', CURRENT_TIMESTAMP - INTERVAL '8 days'  + INTERVAL '2 hours'),
    -- S3 completed individual (30m)
    (3,  3,  10, 3,  'attended',  CURRENT_TIMESTAMP - INTERVAL '10 days', CURRENT_TIMESTAMP - INTERVAL '8 days'  + INTERVAL '1 hour'),
    -- S4 completed group (60m, 3 learners: users 2, 5, 6)
    (4,  4,  2,  4,  'attended',  CURRENT_TIMESTAMP - INTERVAL '9 days',  CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    (5,  4,  5,  5,  'attended',  CURRENT_TIMESTAMP - INTERVAL '9 days',  CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    (6,  4,  6,  6,  'attended',  CURRENT_TIMESTAMP - INTERVAL '9 days',  CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    -- S5 completed individual (60m)
    (7,  5,  8,  7,  'attended',  CURRENT_TIMESTAMP - INTERVAL '9 days',  CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    -- S6 completed individual (30m, later disputed for policy breach)
    (8,  6,  7,  8,  'attended',  CURRENT_TIMESTAMP - INTERVAL '11 days', CURRENT_TIMESTAMP - INTERVAL '10 days' + INTERVAL '1 hour'),
    -- S7 scheduled future individual
    (9,  7,  4,  9,  'enrolled',  CURRENT_TIMESTAMP - INTERVAL '2 days',  NULL),
    -- S8 scheduled future group (3 pilot learners: users 7, 6, 10)
    (10, 8,  7,  10, 'enrolled',  CURRENT_TIMESTAMP - INTERVAL '2 days',  NULL),
    (11, 8,  6,  11, 'enrolled',  CURRENT_TIMESTAMP - INTERVAL '2 days',  NULL),
    (12, 8,  10, 12, 'enrolled',  CURRENT_TIMESTAMP - INTERVAL '2 days',  NULL),
    -- S9..S11 cancelled sessions
    (13, 9,  7,  13, 'cancelled', CURRENT_TIMESTAMP - INTERVAL '8 days',  NULL),
    (14, 10, 3,  14, 'cancelled', CURRENT_TIMESTAMP - INTERVAL '7 days',  NULL),
    (15, 11, 6,  15, 'cancelled', CURRENT_TIMESTAMP - INTERVAL '6 days',  NULL),
    -- S12 disputed session with no_show claim
    (16, 12, 10, 16, 'no_show',   CURRENT_TIMESTAMP - INTERVAL '4 days',  NULL);

-- ============================================================================
-- 10. review (7 rows: strictly on completed/attended participations; ratings 1..5;
--     includes individual + multiple group reviews and NULL comment edge case)
-- ============================================================================
INSERT INTO review (review_id, participant_id, rating, comment, created_at)
VALUES
    (1, 1, 5, 'Very clear explanations and practical Python exercises!',                                     CURRENT_TIMESTAMP - INTERVAL '9 days'  + INTERVAL '3 hours'),
    (2, 2, 4, NULL,                                                                                          CURRENT_TIMESTAMP - INTERVAL '8 days'  + INTERVAL '3 hours'),
    (3, 3, 3, 'Good basic chord practice, though the student center area was slightly noisy.',               CURRENT_TIMESTAMP - INTERVAL '8 days'  + INTERVAL '2 hours'),
    (4, 4, 5, 'Great group speaking dynamics and constructive pronunciation feedback.',                      CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '3 hours'),
    (5, 5, 4, 'Well-moderated discussion topics and helpful vocabulary notes for everyone.',                 CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '4 hours'),
    (6, 7, 2, 'Session felt rushed and skipped several Figma component variant steps.',                      CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '3 hours'),
    (7, 8, 1, 'Instructor did not teach concepts and tried to promote off-platform paid homework services.', CURRENT_TIMESTAMP - INTERVAL '10 days' + INTERVAL '2 hours');

-- ============================================================================
-- 11. referral (3 rows: rewarded, qualified, pending; inviter <> invitee)
-- ============================================================================
INSERT INTO referral (
    referral_id, inviter_user_id, invitee_user_id,
    referral_status, created_at, qualified_at
)
VALUES
    (1, 2, 6,  'rewarded',  CURRENT_TIMESTAMP - INTERVAL '20 days', CURRENT_TIMESTAMP - INTERVAL '18 days'),
    (2, 3, 7,  'qualified', CURRENT_TIMESTAMP - INTERVAL '17 days', CURRENT_TIMESTAMP - INTERVAL '15 days'),
    (3, 4, 11, 'pending',   CURRENT_TIMESTAMP - INTERVAL '2 days',  NULL);

-- ============================================================================
-- 12. cancellation (3 rows: 1 free, 1 learner late_penalty, 1 instructor late_penalty)
-- ============================================================================
INSERT INTO cancellation (
    cancellation_id, session_id, cancelled_by_user_id,
    cancelled_at, reason, cancellation_type
)
VALUES
    (1, 9,  7, CURRENT_TIMESTAMP - INTERVAL '8 days' + INTERVAL '4 hours',   'Midterm exam schedule changed; cancelling 44 hours in advance.',       'free'),
    (2, 10, 3, CURRENT_TIMESTAMP - INTERVAL '5 days' - INTERVAL '1 hour',    'Unexpected lab overtime; learner cancelling 1 hour before start.',     'late_penalty'),
    (3, 11, 2, CURRENT_TIMESTAMP - INTERVAL '4 days' - INTERVAL '30 minutes','Urgent family errand; instructor cancelling 30 minutes before start.', 'late_penalty');

-- ============================================================================
-- 13. credit_transaction (23 rows: WELCOME_BONUS, REFERRAL_BONUS, LESSON_PAYMENT,
--     CANCELLATION_PENALTY; strictly <= 1 non-null context per row)
-- ============================================================================
INSERT INTO credit_transaction (
    transaction_id, source_account_id, destination_account_id,
    session_id, referral_id, cancellation_id,
    transaction_type, amount, created_at
)
VALUES
    -- Welcome bonuses for verified members (+120 each; admin & pending user excluded)
    (1,  NULL, 2,  NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '25 days'),
    (2,  NULL, 3,  NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '25 days'),
    (3,  NULL, 4,  NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '25 days'),
    (4,  NULL, 5,  NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '25 days'),
    (5,  NULL, 8,  NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '22 days'),
    (6,  NULL, 9,  NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '22 days'),
    (7,  NULL, 10, NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '22 days'),
    (8,  NULL, 12, NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '22 days'),
    (9,  NULL, 6,  NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '19 days'),
    (10, NULL, 7,  NULL, NULL, NULL, 'WELCOME_BONUS',        120, CURRENT_TIMESTAMP - INTERVAL '16 days'),
    -- Referral bonuses for rewarded referral #1 (+30 inviter Ayşe, +30 invitee Zeynep)
    (11, NULL, 2,  NULL, 1,    NULL, 'REFERRAL_BONUS',       30,  CURRENT_TIMESTAMP - INTERVAL '18 days'),
    (12, NULL, 6,  NULL, 1,    NULL, 'REFERRAL_BONUS',       30,  CURRENT_TIMESTAMP - INTERVAL '18 days'),
    -- Lesson payments for completed individual sessions (1 credit = 1 minute)
    (13, 7,    12, 6,    NULL, NULL, 'LESSON_PAYMENT',       30,  CURRENT_TIMESTAMP - INTERVAL '10 days' + INTERVAL '1 hour'),
    (14, 3,    2,  1,    NULL, NULL, 'LESSON_PAYMENT',       60,  CURRENT_TIMESTAMP - INTERVAL '9 days'  + INTERVAL '2 hours'),
    (15, 9,    2,  2,    NULL, NULL, 'LESSON_PAYMENT',       90,  CURRENT_TIMESTAMP - INTERVAL '8 days'  + INTERVAL '2 hours'),
    (16, 10,   5,  3,    NULL, NULL, 'LESSON_PAYMENT',       30,  CURRENT_TIMESTAMP - INTERVAL '8 days'  + INTERVAL '1 hour'),
    -- Lesson payments for completed 60-min group session S4 (45 credits x 3 learners = 135 credits to Dr. Elif)
    (17, 2,    4,  4,    NULL, NULL, 'LESSON_PAYMENT',       45,  CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    (18, 5,    4,  4,    NULL, NULL, 'LESSON_PAYMENT',       45,  CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    (19, 6,    4,  4,    NULL, NULL, 'LESSON_PAYMENT',       45,  CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    -- Lesson payment for completed individual session S5
    (20, 8,    6,  5,    NULL, NULL, 'LESSON_PAYMENT',       60,  CURRENT_TIMESTAMP - INTERVAL '7 days'  + INTERVAL '2 hours'),
    -- Late cancellation penalties (cancellation_id populated, session_id IS NULL)
    (21, 3,    4,  NULL, NULL, 2,    'CANCELLATION_PENALTY', 15,  CURRENT_TIMESTAMP - INTERVAL '5 days'  - INTERVAL '1 hour'),
    (22, 2,    6,  NULL, NULL, 3,    'CANCELLATION_PENALTY', 15,  CURRENT_TIMESTAMP - INTERVAL '4 days'  - INTERVAL '30 minutes'),
    (23, NULL, 13, NULL, NULL, NULL, 'WELCOME_BONUS', 120, CURRENT_TIMESTAMP - INTERVAL '1 day');

-- Reconcile every wallet with the ledger, including those with no transactions.
UPDATE credit_account AS wallet
SET balance = COALESCE(
    (SELECT SUM(amount) FROM credit_transaction WHERE destination_account_id = wallet.credit_account_id), 0
) - COALESCE(
    (SELECT SUM(amount) FROM credit_transaction WHERE source_account_id = wallet.credit_account_id), 0
);

-- ============================================================================
-- 14. dispute (4 rows: open, under_review, resolved, dismissed;
--     covers both transaction_id IS NOT NULL and transaction_id IS NULL)
-- ============================================================================
INSERT INTO dispute (
    dispute_id, opened_by_user_id, transaction_id,
    description, dispute_status, opened_at, resolved_at
)
VALUES
    (1, 10, NULL, 'Marked no_show in Session 12, but the Google Meet link returned an invalid room code for 20 minutes.',       'open',         CURRENT_TIMESTAMP - INTERVAL '2 days'  + INTERVAL '2 hours', NULL),
    (2, 3,  21,   'Requesting late cancellation penalty review due to campus Wi-Fi outage prior to Session 10.',                'under_review', CURRENT_TIMESTAMP - INTERVAL '5 days'  + INTERVAL '2 hours', NULL),
    (3, 7,  13,   'Instructor in Session 6 did not teach Python and solicited paid homework work against university policies.', 'resolved',     CURRENT_TIMESTAMP - INTERVAL '10 days' + INTERVAL '3 hours', CURRENT_TIMESTAMP - INTERVAL '9 days'),
    (4, 12, NULL, 'Claiming missing referral bonus credits despite registering without an invitation.',                         'dismissed',    CURRENT_TIMESTAMP - INTERVAL '12 days',                      CURRENT_TIMESTAMP - INTERVAL '11 days');

-- ============================================================================
-- 15. admin_action (3 rows: single target column populated per row, consistent
--     with resolved dispute #3, removed listing #7, and suspended user #12)
-- ============================================================================
INSERT INTO admin_action (
    action_id, admin_user_id,
    target_user_id, target_listing_id, target_dispute_id,
    action_type, reason, action_at
)
VALUES
    (1, 1, NULL, NULL, 3,    'RESOLVE_DISPUTE', 'Confirmed academic integrity violation in Session 6; upheld learner dispute findings.',         CURRENT_TIMESTAMP - INTERVAL '9 days'),
    (2, 1, NULL, 7,    NULL, 'REMOVE_LISTING',  'Removed listing offering paid homework/exam solutions in violation of university honor code.', CURRENT_TIMESTAMP - INTERVAL '9 days' + INTERVAL '10 minutes'),
    (3, 1, 12,   NULL, NULL, 'SUSPEND_USER',    'Suspended user account following confirmed academic dishonesty listing and upheld dispute.',   CURRENT_TIMESTAMP - INTERVAL '9 days' + INTERVAL '15 minutes');

-- ============================================================================
-- Synchronize identity sequences with seeded primary key values so subsequent
-- application INSERTs and negative tests advance cleanly without PK collisions.
-- ============================================================================
DO $$
BEGIN
    PERFORM setval(pg_get_serial_sequence('institution',         'institution_id'),    (SELECT MAX(institution_id)    FROM institution),         true);
    PERFORM setval(pg_get_serial_sequence('user_account',        'user_id'),           (SELECT MAX(user_id)           FROM user_account),        true);
    PERFORM setval(pg_get_serial_sequence('affiliation',         'affiliation_id'),    (SELECT MAX(affiliation_id)    FROM affiliation),         true);
    PERFORM setval(pg_get_serial_sequence('credit_account',      'credit_account_id'), (SELECT MAX(credit_account_id) FROM credit_account),      true);
    PERFORM setval(pg_get_serial_sequence('skill_category',      'category_id'),       (SELECT MAX(category_id)       FROM skill_category),      true);
    PERFORM setval(pg_get_serial_sequence('teaching_listing',    'listing_id'),        (SELECT MAX(listing_id)        FROM teaching_listing),    true);
    PERFORM setval(pg_get_serial_sequence('learning_request',    'request_id'),        (SELECT MAX(request_id)        FROM learning_request),    true);
    PERFORM setval(pg_get_serial_sequence('teaching_session',    'session_id'),        (SELECT MAX(session_id)        FROM teaching_session),    true);
    PERFORM setval(pg_get_serial_sequence('session_participant', 'participant_id'),    (SELECT MAX(participant_id)    FROM session_participant), true);
    PERFORM setval(pg_get_serial_sequence('review',              'review_id'),         (SELECT MAX(review_id)         FROM review),              true);
    PERFORM setval(pg_get_serial_sequence('referral',            'referral_id'),       (SELECT MAX(referral_id)       FROM referral),            true);
    PERFORM setval(pg_get_serial_sequence('cancellation',        'cancellation_id'),   (SELECT MAX(cancellation_id)   FROM cancellation),        true);
    PERFORM setval(pg_get_serial_sequence('credit_transaction',  'transaction_id'),    (SELECT MAX(transaction_id)    FROM credit_transaction),  true);
    PERFORM setval(pg_get_serial_sequence('dispute',             'dispute_id'),        (SELECT MAX(dispute_id)        FROM dispute),             true);
    PERFORM setval(pg_get_serial_sequence('admin_action',        'action_id'),         (SELECT MAX(action_id)         FROM admin_action),        true);
END $$;

COMMIT;

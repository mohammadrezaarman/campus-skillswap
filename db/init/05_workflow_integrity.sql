-- Preserve enrollment history and ensure category trees remain acyclic.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'session_participant'::regclass
                   AND conname = 'uq_session_participant_learner') THEN
        ALTER TABLE session_participant ADD CONSTRAINT uq_session_participant_learner
            UNIQUE (session_id, learner_user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'session_participant'::regclass
                   AND conname = 'uq_session_participant_request') THEN
        ALTER TABLE session_participant ADD CONSTRAINT uq_session_participant_request
            UNIQUE (request_id);
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION check_category_ancestry() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    ancestor_id integer := NEW.parent_category_id;
    visited integer[] := ARRAY[NEW.category_id];
BEGIN
    WHILE ancestor_id IS NOT NULL LOOP
        IF ancestor_id = ANY(visited) THEN
            RAISE EXCEPTION 'Category cycle'
                USING ERRCODE = '23514', CONSTRAINT = 'category_acyclic';
        END IF;

        visited := array_append(visited, ancestor_id);
        -- Lock ancestors so concurrent reparenting cannot invalidate the checks.
        SELECT parent_category_id INTO ancestor_id
        FROM skill_category WHERE category_id = ancestor_id FOR SHARE;
    END LOOP;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_category_ancestry
AFTER INSERT OR UPDATE OF parent_category_id ON skill_category
FOR EACH ROW EXECUTE FUNCTION check_category_ancestry();

-- Trigger validation only covers new writes. Reject pre-existing cycles as well.
DO $$
BEGIN
    IF EXISTS (
        WITH RECURSIVE ancestors(category_id, parent_category_id) AS (
            SELECT category_id, parent_category_id FROM skill_category
            UNION ALL
            SELECT c.category_id, c.parent_category_id
            FROM skill_category c JOIN ancestors a ON c.category_id = a.parent_category_id
        ) CYCLE category_id SET is_cycle USING path
        SELECT 1 FROM ancestors WHERE is_cycle
    ) THEN
        RAISE EXCEPTION 'Existing category cycle must be corrected before upgrading';
    END IF;
END;
$$;

COMMIT;

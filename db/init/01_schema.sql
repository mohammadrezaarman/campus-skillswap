-- Campus SkillSwap - Initial Schema Placeholder
-- Full schema will be added after ER modeling and TBD decisions are finalized.

CREATE TABLE IF NOT EXISTS institutions (
    institution_id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL UNIQUE,
    institution_type VARCHAR(50) NOT NULL,
    email_domain VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

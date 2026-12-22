const { PILOT_ELIGIBLE_INSTITUTION_IDS: institutionIds } = require('../config/rules');
const { check, rows } = require('../http');

function requireInstitution(id) {
  check(institutionIds.includes(id),403,'Institution outside the current pilot');
}

// A pending application can sign in to check its own status. Never use the
// token, email suffix or an account-level flag alone as proof of membership.
async function pilotStatus(db,user) {
  const affiliations = await rows(db,`SELECT affiliation_status FROM affiliation
    WHERE user_id=$1 AND institution_id=ANY($2::int[])
      AND affiliation_status IN ('verified','pending')`,[user.user_id,institutionIds]);
  check(affiliations.length,403,'No affiliation in the current pilot');
  return user.verification_status === 'verified' &&
    affiliations.some(a => a.affiliation_status === 'verified');
}

// Also validate users acting indirectly, e.g. a learner selected by an instructor.
// Multiple eligible affiliations still represent one member.
async function requireMembers(tx,ids,status = 409) {
  const members = await rows(tx,`SELECT u.user_id FROM user_account u JOIN affiliation a USING(user_id)
    WHERE u.user_id=ANY($1::int[]) AND u.account_status='active' AND u.verification_status='verified'
      AND a.institution_id=ANY($2::int[]) AND a.affiliation_status='verified'
    ORDER BY u.user_id,a.affiliation_id FOR SHARE OF u,a`,[ids,institutionIds]);
  check(new Set(members.map(m => m.user_id)).size === new Set(ids).size,
    status,'Active verified pilot membership required');
}

module.exports = { institutionIds, requireInstitution, pilotStatus, requireMembers };

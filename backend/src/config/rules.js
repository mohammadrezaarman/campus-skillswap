// PROVISIONAL / TBD: keep policy defaults together until team approval.
// REQUEST_REUSE_POLICY (TBD): currently one session per request, even after cancellation.
// Group late-cancellation distribution (TBD): an instructor pays each active learner
// in participant ID order, subject to the balance rule. A learner pays the instructor.
const rules = {
  "WELCOME_BONUS_CREDITS": 120,
  "AUTO_VERIFY_DEU_EMAIL": true,
  "PILOT_ELIGIBLE_INSTITUTION_IDS": "1",
  "ALLOWED_AUTO_VERIFY_DOMAINS": "ogr.deu.edu.tr,deu.edu.tr",
  "REFERRAL_INVITER_BONUS": 30,
  "REFERRAL_INVITEE_BONUS": 30,
  "REFERRAL_TRIGGER": "on_verification",
  "GROUP_DISCOUNT_RATE": 0.75,
  "GROUP_MIN_PARTICIPANTS": 2,
  "GROUP_MAX_PARTICIPANTS": 10,
  "FREE_CANCELLATION_CUTOFF_HOURS": 2,
  "LATE_CANCELLATION_PENALTY_CREDITS": 15,
  "ALLOW_NEGATIVE_BALANCE_ON_PENALTY": false,
  "RATING_MIN": 1,
  "RATING_MAX": 5,
  "LISTING_QUOTA_MODE": "per_session"
};
function check(ok, key) {
  if (!ok) throw new Error('Invalid policy: ' + key);
}
for (const [key, value] of Object.entries(rules)) {
  const raw = process.env[key];
  if (raw === undefined) continue;
  if (typeof value === 'boolean') {
    check(['true', 'false'].includes(raw), key);
    rules[key] = raw === 'true';
  } else if (typeof value === 'number') {
    const n = Number(raw);
    check(raw.trim() && Number.isFinite(n) && n >= 0 && n <= 2147483647 &&
      (key === 'GROUP_DISCOUNT_RATE' || Number.isInteger(n)), key);
    rules[key] = n;
  } else rules[key] = raw;
}
// Phase I and II scope. The seed identifies DEU as institution 1.
const pilotIds = rules.PILOT_ELIGIBLE_INSTITUTION_IDS.split(',').map(v => v.trim());
check(pilotIds.every(id => /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647),
  'PILOT_ELIGIBLE_INSTITUTION_IDS');
rules.PILOT_ELIGIBLE_INSTITUTION_IDS = Object.freeze([...new Set(pilotIds.map(Number))]);
// A domain suffix alone is only a demo shortcut. Production requires admin verification.
if (process.env.NODE_ENV === 'production') rules.AUTO_VERIFY_DEU_EMAIL = false;
rules.ALLOWED_AUTO_VERIFY_DOMAINS = Object.freeze(
  rules.ALLOWED_AUTO_VERIFY_DOMAINS.split(',').map(d => d.trim().toLowerCase()).filter(Boolean));
check(rules.GROUP_MIN_PARTICIPANTS >= 2 && rules.GROUP_MAX_PARTICIPANTS >= rules.GROUP_MIN_PARTICIPANTS, 'group size');
check(rules.GROUP_DISCOUNT_RATE > 0 && rules.GROUP_DISCOUNT_RATE < 1, 'group rate');
check(rules.RATING_MIN >= 1 && rules.RATING_MAX <= 32767 && rules.RATING_MIN <= rules.RATING_MAX, 'ratings');
check(['on_verification','on_first_completed_session'].includes(rules.REFERRAL_TRIGGER), 'referral trigger');
check(rules.LISTING_QUOTA_MODE === 'per_session', 'listing quota');
module.exports = Object.freeze(rules);

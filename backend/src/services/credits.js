const rules = require('../config/rules');
const { rows, check } = require('../http');
const { institutionIds } = require('./pilot');

function charge(minutes, group, count) {
  if (!group) return minutes;
  check(count >= rules.GROUP_MIN_PARTICIPANTS && count <= rules.GROUP_MAX_PARTICIPANTS, 409, 'Invalid group size');
  return Math.min(minutes - 1, Math.max(Math.floor(minutes / count) + 1,
    Math.round(minutes * rules.GROUP_DISCOUNT_RATE)));
}

// Collect all transfers before taking wallet locks, including referral recipients.
async function bonuses(tx, users, trigger) {
  const payments = [];
  if (trigger === 'on_verification') {
    payments.push({ to: users[0], amount: rules.WELCOME_BONUS_CREDITS, type: 'WELCOME_BONUS' });
  }
  if (rules.REFERRAL_TRIGGER === trigger) {
    // The current lesson is still scheduled. Exclude earlier completions even if a
    // referral was imported late or the trigger changed after enrollment.
    const refs = await rows(tx, `SELECT r.* FROM referral r JOIN user_account u ON u.user_id=r.inviter_user_id
      WHERE invitee_user_id=ANY($1::int[]) AND u.account_status='active' AND u.verification_status='verified'
      AND referral_status IN ('pending','qualified')
      AND EXISTS (SELECT 1 FROM affiliation a WHERE a.user_id=r.inviter_user_id
        AND a.affiliation_status='verified' AND a.institution_id=ANY($3::int[]) FOR SHARE OF a)
      AND ($2 OR NOT EXISTS (
        SELECT 1 FROM teaching_session s JOIN teaching_listing l USING(listing_id)
        WHERE s.session_status='completed' AND (l.instructor_user_id=r.invitee_user_id
          OR EXISTS (SELECT 1 FROM session_participant p WHERE p.session_id=s.session_id
            AND p.learner_user_id=r.invitee_user_id AND p.participation_status='attended'))
      )) ORDER BY referral_id FOR UPDATE OF r FOR SHARE OF u`, [users,trigger === 'on_verification',institutionIds]);
    for (const r of refs) {
      await tx.query(`UPDATE referral SET referral_status='rewarded', qualified_at=COALESCE(qualified_at,NOW())
        WHERE referral_id=$1`, [r.referral_id]);
      const context = { type:'REFERRAL_BONUS', referral:r.referral_id };
      payments.push({ ...context, to:r.inviter_user_id, amount:rules.REFERRAL_INVITER_BONUS },
        { ...context, to:r.invitee_user_id, amount:rules.REFERRAL_INVITEE_BONUS });
    }
  }
  return payments;
}

// credit_transaction_single_context permits zero contexts for any type.
// Require the correct context and source before taking locks or writing a batch.
const contexts = new Map([
  ['LESSON_PAYMENT', 'session'],
  ['CANCELLATION_PENALTY', 'cancellation'],
  ['REFERRAL_BONUS', 'referral'],
  ['WELCOME_BONUS', null],
  ['ADMIN_ADJUSTMENT', null],
]);
const validId = value => Number.isInteger(value) && value > 0 && value <= 2147483647;

function validatePayment(p) {
  const context = contexts.get(p.type);
  check(context !== undefined && validId(p.to),422,'Invalid credit type or destination');
  const transfer = context === 'session' || context === 'cancellation';
  check(transfer ? validId(p.from) && p.from !== p.to : p.from == null,422,'Invalid credit source');
  for (const key of ['session','cancellation','referral']) {
    check(key === context ? validId(p[key]) : p[key] == null,422,'Invalid credit context');
  }
  // A configurable zero bonus or penalty is a no-op, never a ledger row.
  const optional = p.type === 'CANCELLATION_PENALTY' || p.type.endsWith('_BONUS');
  check(validId(p.amount) || (optional && p.amount === 0),422,'Invalid credit amount');
}

async function settle(tx, payments) {
  payments.forEach(validatePayment);
  const ids = [...new Set(payments.flatMap(p => [p.from, p.to]).filter(Boolean))];
  const accounts = await rows(tx, `SELECT w.* FROM credit_account w WHERE w.user_id=ANY($1::int[])
    AND EXISTS (SELECT 1 FROM affiliation a JOIN user_account u USING(user_id)
      WHERE a.user_id=w.user_id AND u.verification_status='verified'
        AND a.affiliation_status='verified' AND a.institution_id=ANY($2::int[]))
    ORDER BY credit_account_id FOR UPDATE OF w`, [ids,institutionIds]);
  check(accounts.length === ids.length,409,'Missing wallet or verified pilot affiliation');
  const wallets = new Map(accounts.map(a => [a.user_id, a]));
  for (const p of payments) {
    const source = wallets.get(p.from);
    const dest = wallets.get(p.to);
    let amount = p.amount;
    if (source) {
      if (p.type === 'CANCELLATION_PENALTY') {
        if (!rules.ALLOW_NEGATIVE_BALANCE_ON_PENALTY) amount = Math.min(amount, Math.max(0, source.balance));
      } else check(source.balance >= amount, 422, 'Insufficient credits');
      source.balance -= amount;
    }
    if (!amount) continue;
    dest.balance += amount;
    await tx.query(`INSERT INTO credit_transaction(source_account_id,destination_account_id,amount,
      transaction_type,session_id,referral_id,cancellation_id,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,NOW())`,
    [source?.credit_account_id, dest.credit_account_id, amount, p.type, p.session, p.referral, p.cancellation]);
  }
  for (const a of accounts) {
    await tx.query('UPDATE credit_account SET balance=$1 WHERE credit_account_id=$2', [a.balance,a.credit_account_id]);
  }
}
module.exports = { charge, bonuses, settle };

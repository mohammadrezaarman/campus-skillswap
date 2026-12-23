const router = require('express').Router();
const db = require('../db');
const { route, check, int, str, choice, rows, one, page } = require('../http');
const { settle, bonuses } = require('../services/credits');
const { requireInstitution, institutionIds } = require('../services/pilot');

// Read the balance and page in one PostgreSQL snapshot, even during settlement.
router.get('/wallet',route('user',({ uid,q }) => one(db,`SELECT w.*, ARRAY(
    SELECT to_jsonb(t) || jsonb_build_object(
      'direction', CASE WHEN destination_account_id=w.credit_account_id THEN 'incoming' ELSE 'outgoing' END,
      'counterparty_name',u.full_name,'reason',c.reason,'title',l.title,
      'context_session_id',s.session_id)
    FROM credit_transaction t LEFT JOIN credit_account a ON a.credit_account_id=
      CASE WHEN destination_account_id=w.credit_account_id THEN source_account_id ELSE destination_account_id END
    LEFT JOIN user_account u USING(user_id)
    LEFT JOIN cancellation c USING(cancellation_id)
    LEFT JOIN teaching_session s ON s.session_id=COALESCE(t.session_id,c.session_id)
    LEFT JOIN teaching_listing l USING(listing_id)
    WHERE source_account_id=w.credit_account_id OR destination_account_id=w.credit_account_id
    ORDER BY transaction_id DESC LIMIT $2 OFFSET $3
  ) AS transactions FROM credit_account w WHERE w.user_id=$1`,[uid,...page(q)])));
router.get('/referrals',route('user',({ uid }) => rows(db,
  'SELECT * FROM referral WHERE inviter_user_id=$1 OR invitee_user_id=$1 ORDER BY referral_id DESC',[uid])));
router.post('/disputes',route('user',async ({ uid,b }) => {
  const tid = b.transaction_id == null ? null : int(b.transaction_id);
  if (tid) {
    const related = await rows(db,`SELECT 1 FROM credit_account a JOIN credit_transaction t
      ON a.credit_account_id IN (source_account_id,destination_account_id) WHERE user_id=$1 AND transaction_id=$2`,[uid,tid]);
    check(related.length,403,'Unrelated transaction');
  }
  return one(db,`INSERT INTO dispute(opened_by_user_id,transaction_id,description,dispute_status,opened_at)
    VALUES($1,$2,$3,'open',NOW()) RETURNING *`,[uid,tid,str(b.description)]);
},201));
router.get('/disputes',route('user',({ uid,admin }) => rows(db,
  'SELECT * FROM dispute WHERE opened_by_user_id=$1 OR $2 ORDER BY dispute_id DESC',[uid,admin])));

function moderate(action,fn) {
  return route('admin',({ uid,id,b }) => db.withTransaction(async tx => {
    const reason = str(b.reason);
    const result = await fn(tx,id,b,uid);
    await tx.query(`INSERT INTO admin_action(admin_user_id,target_user_id,target_listing_id,target_dispute_id,
      action_type,reason,action_at) VALUES($1,$2,$3,$4,$5,$6,NOW())`,
    [uid,result.user_id,result.listing_id,result.dispute_id,action,reason]);
    return result;
  }));
}
router.get('/admin/users',route('admin',({ q }) => rows(db,`
  SELECT user_id,full_name,account_status,verification_status,system_role
  FROM user_account ORDER BY user_id DESC LIMIT $1 OFFSET $2`,page(q))));
router.get('/admin/affiliations',route('admin',({ q }) => rows(db,`
  SELECT a.affiliation_id,a.user_id,u.full_name,a.institution_id,i.name AS institution_name,
         a.membership_type,a.affiliation_status,a.institution_id=ANY($3::int[]) AS pilot_eligible
  FROM affiliation a JOIN user_account u USING(user_id) JOIN institution i USING(institution_id)
  ORDER BY a.affiliation_id DESC LIMIT $1 OFFSET $2`,[...page(q),institutionIds])));
router.post('/admin/affiliations/:id/verify',moderate('verify_affiliation',async (tx,id) => {
  const a = await one(tx,`SELECT a.*,u.verification_status FROM affiliation a JOIN user_account u USING(user_id)
    WHERE affiliation_id=$1 FOR NO KEY UPDATE OF a,u`,[id]);
  requireInstitution(a.institution_id);
  check(['pending','verified'].includes(a.affiliation_status),409,'Cannot verify affiliation');
  const verified = await one(tx,`UPDATE affiliation SET affiliation_status='verified',verified_at=COALESCE(verified_at,NOW())
    WHERE affiliation_id=$1 RETURNING *`,[id]);
  if (a.verification_status !== 'verified') {
    await tx.query("UPDATE user_account SET verification_status='verified' WHERE user_id=$1",[a.user_id]);
    await settle(tx,await bonuses(tx,[a.user_id],'on_verification'));
  }
  return verified;
}));
for (const [action,status,previous] of [['suspend','suspended','active'],['unsuspend','active','suspended']]) {
  router.post('/admin/users/:id/'+action,moderate(action+'_user',async (tx,id,b,uid) => {
    check(id !== uid,409,'Cannot change your own account status');
    const user = await one(tx,'SELECT account_status FROM user_account WHERE user_id=$1 FOR NO KEY UPDATE',[id]);
    check(user.account_status === previous,409,'Invalid account transition');
    return one(tx,'UPDATE user_account SET account_status=$2 WHERE user_id=$1 RETURNING user_id,account_status',[id,status]);
  }));
}
router.post('/admin/listings/:id/remove',moderate('remove_listing',async (tx,id) => {
  const l = await one(tx,'SELECT listing_status FROM teaching_listing WHERE listing_id=$1 FOR NO KEY UPDATE',[id]);
  check(l.listing_status !== 'removed',409,'Listing already removed');
  return one(tx,"UPDATE teaching_listing SET listing_status='removed' WHERE listing_id=$1 RETURNING listing_id,listing_status",[id]);
}));
router.post('/admin/disputes/:id/review',moderate('review_dispute',async (tx,id) => {
  const d = await one(tx,'SELECT dispute_status,resolved_at FROM dispute WHERE dispute_id=$1 FOR UPDATE',[id]);
  check(d.dispute_status === 'open' && !d.resolved_at,409,'Dispute is not open');
  return one(tx,"UPDATE dispute SET dispute_status='under_review' WHERE dispute_id=$1 RETURNING *",[id]);
}));
router.post('/admin/disputes/:id/resolve',moderate('resolve_dispute',async (tx,id,b) => {
  const d = await one(tx,'SELECT * FROM dispute WHERE dispute_id=$1 FOR UPDATE',[id]);
  check(['open','under_review'].includes(d.dispute_status) && !d.resolved_at,409,'Dispute closed');
  const status = choice(b.dispute_status ?? b.status ?? 'resolved','resolved dismissed');
  if (b.adjustment_amount != null) {
    check(status === 'resolved');
    await settle(tx,[{ type:'ADMIN_ADJUSTMENT',to:d.opened_by_user_id,amount:int(b.adjustment_amount) }]);
  }
  return one(tx,'UPDATE dispute SET dispute_status=$2,resolved_at=NOW() WHERE dispute_id=$1 RETURNING *',[id,status]);
}));
router.get('/admin/actions',route('admin',({ q }) => rows(db,`
  SELECT action_id,admin_user_id,target_user_id,target_listing_id,target_dispute_id,
         action_type,reason,action_at
  FROM admin_action ORDER BY action_at DESC,action_id DESC LIMIT $1 OFFSET $2`,page(q))));

router.get('/admin/query-logs',route('admin',({ q }) => rows(db,`SELECT * FROM query_log
  WHERE ($1::int IS NULL OR user_id=$1) AND ($2::boolean IS NULL OR success=$2)
    AND (NOT $3::boolean OR sql_text LIKE 'CALL %')
  ORDER BY log_id DESC LIMIT $4 OFFSET $5`,
[q.user_id == null ? null : int(q.user_id),q.success == null ? null : choice(q.success,'true false'),
  choice(q.calls_only ?? 'false','true false'),...page(q)])));
module.exports = router;

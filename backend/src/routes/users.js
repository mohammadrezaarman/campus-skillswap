const router = require('express').Router();
const db = require('../db');
const rules = require('../config/rules');
const { route, check, int, str, optional, choice, rows, one } = require('../http');
const { bonuses, settle } = require('../services/credits');
const { requireInstitution, pilotStatus, requireMembers } = require('../services/pilot');

function email(value) {
  const address = str(value, 255).toLowerCase();
  const [local,domain,...rest] = address.split('@');
  check(!rest.length && local.length <= 64 && /^[^\s.@]+(?:\.[^\s.@]+)*$/.test(local)
    && domain?.includes('.') && domain.split('.').every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)),400,'Invalid email');
  return address;
}
function password(value) {
  check(typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value) <= 72, 400, 'Password must be 8+ characters and at most 72 bytes');
  return value;
}

router.post('/auth/register', route('public', async ({ b }) => {
  const address = email(b.email);
  const name = str(b.full_name,100);
  const institution = int(b.institution_id);
  requireInstitution(institution);
  const membership = choice(b.membership_type, 'student academic_staff administrative_staff');
  check(!(b.inviter_email != null && b.inviter_user_id != null));
  const inviter = b.inviter_email == null ? null : email(b.inviter_email);
  check(inviter !== address, 422, 'Cannot refer yourself');
  const hash = await require('bcryptjs').hash(password(b.password), 12);
  return db.withTransaction(async tx => {
    const school = await one(tx,'SELECT name FROM institution WHERE institution_id=$1',[institution]);
    const verified = rules.AUTO_VERIFY_DEU_EMAIL && school.name === 'Dokuz Eylül University'
      && rules.ALLOWED_AUTO_VERIFY_DOMAINS.includes(address.split('@')[1]);
    const status = verified ? 'verified' : 'pending';
    const user = await one(tx, `INSERT INTO user_account(full_name,email,password_hash,verification_status,
      account_status,system_role,bio,created_at) VALUES($1,$2,$3,$4,'active','member',$5,NOW())
      RETURNING user_id,full_name,email,verification_status,account_status,system_role,bio`,
    [name,address,hash,status,optional(b.bio)]);
    const uid = user.user_id;
    await tx.query(`INSERT INTO affiliation(user_id,institution_id,membership_type,affiliation_status,verified_at)
      VALUES($1,$2,$3,$4,CASE WHEN $5 THEN NOW() END)`, [uid,institution,membership,status,verified]);
    await tx.query('INSERT INTO credit_account(user_id,balance) VALUES($1,0)', [uid]);
    if (inviter || b.inviter_user_id != null) {
      const ref = await one(tx,'SELECT user_id FROM user_account WHERE email=$1 OR user_id=$2',
        [inviter,inviter ? null : int(b.inviter_user_id)],{ redactParams:[0] });
      check(ref.user_id !== uid,422,'Cannot refer yourself');
      await requireMembers(tx,[ref.user_id],422);
      await tx.query(`INSERT INTO referral(inviter_user_id,invitee_user_id,referral_status,created_at)
        VALUES($1,$2,'pending',NOW())`, [ref.user_id,uid]);
    }
    if (verified) await settle(tx, await bonuses(tx,[uid],'on_verification'));
    return { user };
  });
},201));

router.post('/auth/login', route('public', async ({ b }) => {
  const { jwtSecret, jwtExpiresIn } = require('../config');
  const pass = password(b.password);
  const [record] = await rows(db,`SELECT user_id,full_name,email,bio,verification_status,account_status,
    system_role,created_at,password_hash FROM user_account WHERE email=$1`,[email(b.email)]);
  check(record && await require('bcryptjs').compare(pass,record.password_hash),401,'Invalid credentials');
  check(record.account_status === 'active',403,'Account inactive');
  const { password_hash, ...user } = record;
  user.pilot_eligible = await pilotStatus(db,user);
  const token = require('jsonwebtoken').sign({},jwtSecret,{ subject:String(user.user_id), expiresIn:jwtExpiresIn });
  return { token,user };
}));

function affiliations(uid, publicOnly) {
  return rows(db,`SELECT a.affiliation_id,i.institution_id,i.name,a.membership_type,a.affiliation_status,a.verified_at
    FROM affiliation a JOIN institution i USING(institution_id)
    WHERE a.user_id=$1 AND (NOT $2 OR a.affiliation_status='verified')`,[uid,publicOnly]);
}
router.get('/auth/me',route('account',async ({ user,uid }) => ({
  ...user, affiliations:await affiliations(uid,false),
  ...await one(db,'SELECT balance FROM credit_account WHERE user_id=$1',[uid])
})));
router.patch('/users/me',route('user',({ uid,b }) => {
  check(Object.keys(b).every(key => ['full_name','bio'].includes(key)),400,'Invalid profile fields');
  check(b.full_name !== undefined || b.bio !== undefined);
  return one(db,`UPDATE user_account SET full_name=COALESCE($2,full_name),bio=CASE WHEN $3 THEN $4 ELSE bio END
    WHERE user_id=$1 RETURNING user_id,full_name,bio`,
  [uid,b.full_name === undefined ? null : str(b.full_name,100),b.bio !== undefined,optional(b.bio)]);
}));
router.get('/users/:id',route('public',async ({ uid,id,admin }) => {
  const user = await one(db,'SELECT user_id,full_name,bio,email FROM user_account WHERE user_id=$1',[id]);
  if (!admin && uid !== id) delete user.email;
  const rating = await one(db,`SELECT COUNT(*)::int AS review_count,ROUND(AVG(rating),2) AS average_rating
    FROM teaching_listing JOIN teaching_session USING(listing_id)
    JOIN session_participant USING(session_id) JOIN review USING(participant_id) WHERE instructor_user_id=$1`,[id]);
  return { ...user,...rating,affiliations:await affiliations(id,true) };
}));
module.exports = router;

const router = require('express').Router();
const db = require('../db');
const { institutionIds, requireMembers } = require('../services/pilot');
const { route, check, int, str, optional, choice, rows, one, page } = require('../http');

const levels = 'beginner intermediate advanced';
const modes = 'online in_person hybrid';
const statuses = 'draft active paused completed';

router.post('/categories',route('admin',({ b }) => db.withTransaction(async tx => {
  const parent = b.parent_category_id == null ? null : int(b.parent_category_id);
  if (parent) {
    const tree = await one(tx,`WITH RECURSIVE ancestors AS (
      SELECT category_id,parent_category_id FROM skill_category WHERE category_id=$1
      UNION SELECT c.category_id,c.parent_category_id FROM skill_category c
      JOIN ancestors a ON c.category_id=a.parent_category_id)
      SELECT COUNT(*)::int AS depth,BOOL_OR(parent_category_id IS NULL) AS rooted FROM ancestors`,[parent]);
    check(tree.depth,404,'Parent missing');
    check(tree.rooted,409,'Category cycle');
  }
  return one(tx,'INSERT INTO skill_category(name,description,parent_category_id) VALUES($1,$2,$3) RETURNING *',
    [str(b.name,100),optional(b.description),parent]);
}),201));

router.get('/listings',route('public',({ q,uid,admin }) => rows(db,`WITH RECURSIVE subtree AS (
  SELECT category_id FROM skill_category WHERE category_id=$1
  UNION SELECT c.category_id FROM skill_category c JOIN subtree s ON c.parent_category_id=s.category_id)
  SELECT l.*,u.full_name AS instructor_name,c.name AS category_name,
    EXISTS(SELECT 1 FROM affiliation WHERE user_id=u.user_id AND affiliation_status='verified') AS verified_affiliation,
    (SELECT ROUND(AVG(rating),2) FROM teaching_session JOIN session_participant USING(session_id)
      JOIN review USING(participant_id) WHERE listing_id=l.listing_id) AS average_rating
  FROM teaching_listing l JOIN user_account u ON u.user_id=l.instructor_user_id
  JOIN skill_category c USING(category_id)
  WHERE ($1::int IS NULL OR l.category_id IN (SELECT category_id FROM subtree))
    AND ($2::text IS NULL OR l.title ILIKE '%'||$2||'%' OR l.description ILIKE '%'||$2||'%')
    AND ($3::text IS NULL OR l.level=$3) AND ($4::text IS NULL OR l.teaching_mode=$4)
    AND l.listing_status=$5 AND ($6::int IS NULL OR l.instructor_user_id=$6)
    AND ($9 OR (u.verification_status='verified' AND EXISTS (
      SELECT 1 FROM affiliation a WHERE a.user_id=u.user_id AND a.affiliation_status='verified'
        AND a.institution_id=ANY($11::int[]))
      AND (l.instructor_user_id=$10 OR (l.listing_status <> 'draft' AND u.account_status='active'))))
  ORDER BY listing_id DESC LIMIT $7 OFFSET $8`,
[q.category_id == null ? null : int(q.category_id),optional(q.q,200),q.level == null ? null : choice(q.level,levels),
  q.teaching_mode == null ? null : choice(q.teaching_mode,modes),choice(q.status ?? 'active',statuses),
  q.instructor_user_id == null ? null : int(q.instructor_user_id),...page(q),admin,uid,institutionIds])));

async function usage(tx,id) {
  return one(tx,`SELECT COUNT(*)::int AS sessions,COALESCE(SUM(duration_minutes),0)::int AS minutes
    FROM teaching_session WHERE listing_id=$1 AND session_status IN ('scheduled','completed')`,[id]);
}
// Lock listing before requests.
async function activeListing(tx,id,owner) {
  const l = await one(tx,'SELECT * FROM teaching_listing WHERE listing_id=$1 FOR NO KEY UPDATE',[id]);
  if (owner) check(owner === l.instructor_user_id,403,'Instructor required');
  check(l.listing_status === 'active',409,'Listing inactive');
  await requireMembers(tx,[l.instructor_user_id]);
  return l;
}
async function reserve(tx,id,minutes,owner) {
  const l = await activeListing(tx,id,owner);
  const used = await usage(tx,id);
  check(used.sessions < l.offered_session_count &&
    used.minutes + (minutes ?? l.session_duration_minutes) <= l.total_teaching_hours * 60,409,'Quota exhausted');
  return l;
}
router.get('/listings/:id',route('public',async ({ id,uid,admin }) => {
  const l = await one(db,`SELECT l.*,c.name AS category_name,u.full_name AS instructor_name
    FROM teaching_listing l JOIN skill_category c USING(category_id)
    JOIN user_account u ON u.user_id=l.instructor_user_id WHERE listing_id=$1 AND listing_status <> 'removed'
    AND ($2 OR (u.verification_status='verified' AND EXISTS (
      SELECT 1 FROM affiliation a WHERE a.user_id=u.user_id AND a.affiliation_status='verified'
        AND a.institution_id=ANY($4::int[]))
      AND (l.instructor_user_id=$3 OR (l.listing_status <> 'draft' AND u.account_status='active'))))`,
  [id,admin,uid,institutionIds]);
  const used = await usage(db,id);
  const reviews = await rows(db,`SELECT r.* FROM teaching_session JOIN session_participant USING(session_id)
    JOIN review r USING(participant_id) WHERE listing_id=$1 ORDER BY review_id DESC`,[id]);
  return { ...l,reviews,remaining_sessions:l.offered_session_count-used.sessions,
    remaining_hours:Number(l.total_teaching_hours)-used.minutes/60 };
}));

function fields(b) {
  const hours = b.total_teaching_hours;
  check(['number','string'].includes(typeof hours) && /^\d{1,6}(\.\d{1,2})?$/.test(hours) && Number(hours)>0);
  return [int(b.category_id),str(b.title,200),str(b.description),choice(b.level,levels),
    int(b.session_duration_minutes,30),hours,int(b.offered_session_count),choice(b.teaching_mode,modes),
    optional(b.platform,100),optional(b.communication_preference,100),optional(b.availability_notes)];
}
router.post('/listings',route('verified',({ uid,b }) => one(db,`INSERT INTO teaching_listing(category_id,title,
  description,level,session_duration_minutes,total_teaching_hours,offered_session_count,teaching_mode,platform,
  communication_preference,availability_notes,instructor_user_id,listing_status,created_at)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW()) RETURNING *`,
[...fields(b),uid,choice(b.listing_status ?? 'active','draft active')]),201));

function edit(statusOnly) {
  return route('user',({ uid,id,b }) => db.withTransaction(async tx => {
    const l = await one(tx,'SELECT * FROM teaching_listing WHERE listing_id=$1 FOR UPDATE',[id]);
    check(l.instructor_user_id === uid,403,'Owner required');
    check(l.listing_status !== 'removed',409,'Listing removed');
    if (statusOnly) return one(tx,'UPDATE teaching_listing SET listing_status=$2 WHERE listing_id=$1 RETURNING *',
      [id,choice(b.listing_status ?? b.status,statuses)]);
    const editable = ['category_id','title','description','level','session_duration_minutes',
      'total_teaching_hours','offered_session_count','teaching_mode','platform',
      'communication_preference','availability_notes'];
    check(Object.keys(b).length && Object.keys(b).every(key => editable.includes(key)),400,'Invalid listing fields');
    const next = { ...l,...b };
    const values = fields(next);
    const used = await usage(tx,id);
    check(next.offered_session_count >= used.sessions && next.total_teaching_hours*60 >= used.minutes,409,'Below reserved capacity');
    return one(tx,`UPDATE teaching_listing SET category_id=$1,title=$2,description=$3,level=$4,
      session_duration_minutes=$5,total_teaching_hours=$6,offered_session_count=$7,teaching_mode=$8,
      platform=$9,communication_preference=$10,availability_notes=$11 WHERE listing_id=$12 RETURNING *`,[...values,id]);
  }));
}
router.patch('/listings/:id',edit(false));
router.patch('/listings/:id/status',edit(true));

router.post('/listings/:id/requests',route('verified',({ uid,id,b }) => db.withTransaction(async tx => {
  const l = await reserve(tx,id);
  check(l.instructor_user_id !== uid,422,'Cannot request your own listing');
  await requireMembers(tx,[uid]);
  return one(tx,`INSERT INTO learning_request(learner_user_id,listing_id,request_status,message,requested_at)
    VALUES($1,$2,'pending',$3,NOW()) RETURNING *`,[uid,id,optional(b.message)]);
}),201));
// The instructor's inbox is derived from committed requests. Polling does not
// mark anything read. A response or withdrawal clears that notification.
router.get('/notifications',route('user',({ uid,q }) => one(db,`WITH pending AS (
    SELECT r.request_id,r.listing_id,l.title,r.requested_at
    FROM learning_request r JOIN teaching_listing l USING(listing_id)
    WHERE l.instructor_user_id=$1 AND r.request_status='pending' AND l.listing_status <> 'removed'
  )
  SELECT COUNT(*)::int AS pending_incoming_requests_count, COUNT(*)::int AS pending_request_count,
    ARRAY(SELECT to_jsonb(p) FROM pending p ORDER BY p.request_id DESC LIMIT $2 OFFSET $3) AS requests
  FROM pending`,[uid,...page(q)])));

router.get('/requests',route('user',({ uid,q }) => rows(db,`SELECT r.*,l.title,l.instructor_user_id
  FROM learning_request r JOIN teaching_listing l USING(listing_id)
  WHERE (($2 <> 'instructor' AND learner_user_id=$1) OR ($2 <> 'learner' AND instructor_user_id=$1))
  AND ($3::text IS NULL OR request_status=$3) ORDER BY request_id DESC`,
[uid,choice(q.role ?? 'all','all learner instructor'),q.status == null ? null : choice(q.status,'pending accepted rejected withdrawn')])));
router.patch('/requests/:id',route('user',({ uid,id,b }) => db.withTransaction(async tx => {
  const status = choice(b.request_status ?? b.status,'accepted rejected withdrawn');
  if (status === 'accepted') {
    const request = await one(tx,'SELECT listing_id,learner_user_id FROM learning_request WHERE request_id=$1',[id]);
    await activeListing(tx,request.listing_id,uid);
    await requireMembers(tx,[request.learner_user_id]);
  }
  const r = await one(tx,`SELECT r.*,l.instructor_user_id FROM learning_request r
    JOIN teaching_listing l USING(listing_id) WHERE request_id=$1 FOR UPDATE OF r`,[id]);
  check(uid === (status === 'withdrawn' ? r.learner_user_id : r.instructor_user_id),403,'Wrong role');
  check(r.request_status === 'pending',409,'Already answered');
  return one(tx,'UPDATE learning_request SET request_status=$2,responded_at=NOW() WHERE request_id=$1 RETURNING *',[id,status]);
})));
module.exports = { router,reserve,activeListing };

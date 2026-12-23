const router = require('express').Router();
const db = require('../db');
const rules = require('../config/rules');
const { production } = require('../config');
const { route, check, int, optional, choice, rows, one } = require('../http');
const { charge, bonuses, settle } = require('../services/credits');
const { reserve, activeListing } = require('./listings');
const { requireMembers } = require('../services/pilot');

function scheduledTime(value) {
  const format = /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:[0-5]\d)$/;
  const match = typeof value === 'string' && format.exec(value);
  check(match && Number.isFinite(Date.parse(value)),400,'Expected ISO timestamp with timezone');
  // Date.parse normalizes impossible dates such as February 30.
  check(new Date(match[1]).toISOString().startsWith(match[1]),400,'Invalid calendar date');
  const time = new Date(value);
  check(time.getTime() > Date.now(),400,'Schedule a future session');
  return time;
}

async function enroll(tx,s,ids,instructor) {
  const requests = await rows(tx,`SELECT * FROM learning_request WHERE listing_id=$1 AND request_status='accepted'
    AND request_id=ANY($2::int[]) ORDER BY request_id FOR UPDATE`,[s.listing_id,ids]);
  check(requests.length === ids.length,422,'Expected distinct accepted requests for this listing');
  const learners = new Set(requests.map(r => r.learner_user_id));
  check(!learners.has(instructor) && learners.size === ids.length,422,'Invalid learners');
  await requireMembers(tx,[...learners]);
  const conflicts = await rows(tx,`SELECT participant_id FROM session_participant
    WHERE request_id=ANY($1::int[]) OR (session_id=$2 AND learner_user_id=ANY($3::int[]))`,[ids,s.session_id,[...learners]]);
  check(!conflicts.length,409,'Request already used or learner already enrolled');
  return rows(tx,`INSERT INTO session_participant(session_id,learner_user_id,request_id,participation_status,joined_at)
    SELECT $1,learner_user_id,request_id,'enrolled',NOW() FROM learning_request
    WHERE request_id=ANY($2::int[]) RETURNING *`,[s.session_id,ids]);
}

router.post('/sessions',route('verified',({ uid,b }) => db.withTransaction(async tx => {
  const type = choice(b.session_type,'individual group');
  const ids = b.request_ids ?? [b.request_id];
  check(Array.isArray(ids) && (type === 'individual' ? ids.length === 1 :
    ids.length >= rules.GROUP_MIN_PARTICIPANTS && ids.length <= rules.GROUP_MAX_PARTICIPANTS),422,'Invalid participant count');
  const time = scheduledTime(b.scheduled_at);
  const duration = b.duration_minutes == null ? null : int(b.duration_minutes,30);
  const l = await reserve(tx,int(b.listing_id),duration,uid);
  const s = await one(tx,`INSERT INTO teaching_session(listing_id,session_type,scheduled_at,duration_minutes,
    meeting_details,session_status) VALUES($1,$2,$3,$4,$5,'scheduled') RETURNING *`,
  [l.listing_id,type,time,duration ?? l.session_duration_minutes,optional(b.meeting_details)],{ redactParams:[4] });
  return { ...s,participants:await enroll(tx,s,ids.map(v => int(v)),uid) };
}),201));

function visible({ id,uid,admin }) {
  return rows(db,`SELECT s.*,l.instructor_user_id,l.title FROM teaching_session s
    JOIN teaching_listing l USING(listing_id) WHERE ($1::int IS NULL OR session_id=$1)
    AND ($2 OR l.instructor_user_id=$3 OR EXISTS(SELECT 1 FROM session_participant p
      WHERE p.session_id=s.session_id AND p.learner_user_id=$3 AND p.participation_status IN ('enrolled','attended')))
    ORDER BY scheduled_at DESC`,[id,admin,uid]);
}
router.get('/sessions',route('user',visible));
router.get('/sessions/:id',route('user',async ctx => {
  const [s] = await visible(ctx);
  check(s,404,'Session not found');
  const roster = await participants(db,ctx.id);
  const learner = roster.find(p => p.learner_user_id === ctx.uid);
  const [myReview] = learner ? await rows(db,`SELECT review_id,rating,comment,created_at
    FROM review WHERE participant_id=$1`,[learner.participant_id]) : [];
  const cancelled = s.instructor_user_id === ctx.uid ? await rows(db,`SELECT learner_user_id
    FROM session_participant WHERE session_id=$1 AND participation_status='cancelled'`,[ctx.id]) : [];
  return { ...s,participants:roster,my_review:myReview ?? null,
    cancelled_learner_ids:cancelled.map(p => p.learner_user_id) };
}));
function participants(tx,id) {
  return rows(tx,`SELECT * FROM session_participant WHERE session_id=$1
    AND participation_status IN ('enrolled','attended') ORDER BY participant_id`,[id]);
}

// All roster changes, confirmations and cancellations serialize on the same row.
function mutate(action) {
  return route('user',ctx => db.withTransaction(async tx => {
    const { id,uid } = ctx;
    const s = await one(tx,`SELECT s.*,l.instructor_user_id,
      s.scheduled_at < NOW()+$2 * INTERVAL '1 hour' AS late FROM teaching_session s
      JOIN teaching_listing l USING(listing_id) WHERE session_id=$1 FOR UPDATE OF s`,[id,rules.FREE_CANCELLATION_CUTOFF_HOURS]);
    const people = await participants(tx,id);
    const instructor = uid === s.instructor_user_id;
    const learner = people.find(p => p.learner_user_id === uid);
    check(instructor || learner,403,'Not enrolled');
    if (action === confirm && s.session_status === 'completed') return s;
    check(s.session_status === 'scheduled',409,'Session closed');
    if (production && action === confirm) {
      check(Date.now() >= s.scheduled_at.getTime() + s.duration_minutes * 60000,409,'Lesson has not ended');
    }
    return action({ ...ctx,tx,s,people,instructor,learner });
  }));
}
router.post('/sessions/:id/participants',mutate(async ({ tx,s,uid,instructor,people,b }) => {
  check(instructor,403,'Instructor required');
  await activeListing(tx,s.listing_id,uid);
  check(s.scheduled_at.getTime() > Date.now(),409,'Session has already started');
  check(s.session_type === 'group' && people.length < rules.GROUP_MAX_PARTICIPANTS &&
    !s.instructor_confirmed_at && !people.some(p => p.learner_confirmed_at),409,'Roster closed');
  return (await enroll(tx,s,[int(b.request_id)],uid))[0];
}));

async function confirm({ tx,s,id,instructor,learner,people }) {
  if (instructor) {
    await tx.query(`UPDATE teaching_session SET instructor_confirmed_at=COALESCE(instructor_confirmed_at,NOW())
      WHERE session_id=$1`,[id]);
  } else {
    await tx.query(`UPDATE session_participant SET participation_status='attended',
      learner_confirmed_at=COALESCE(learner_confirmed_at,NOW()) WHERE participant_id=$1`,[learner.participant_id]);
  }
  if ((instructor || s.instructor_confirmed_at) && people.every(p => p === learner || p.learner_confirmed_at)) {
    await complete(tx,s,people);
  }
  return one(tx,'SELECT * FROM teaching_session WHERE session_id=$1',[id]);
}
router.post('/sessions/:id/confirm',mutate(confirm));

async function complete(tx,s,people,penalties = []) {
  check(people.length,409,'No participants');
  const amount = charge(s.duration_minutes,s.session_type === 'group',people.length);
  const payments = people.map(p => ({ type:'LESSON_PAYMENT',session:s.session_id,amount,
    from:p.learner_user_id,to:s.instructor_user_id }));
  const users = [s.instructor_user_id,...people.map(p => p.learner_user_id)];
  const rewards = await bonuses(tx,users,'on_first_completed_session');
  await settle(tx,[...payments,...penalties,...rewards]);
  await tx.query("UPDATE teaching_session SET session_status='completed' WHERE session_id=$1",[s.session_id]);
}

router.post('/sessions/:id/cancel',mutate(async ({ tx,s,id,uid,instructor,people,b }) => {
  const c = await one(tx,`INSERT INTO cancellation(session_id,cancelled_by_user_id,cancelled_at,reason,cancellation_type)
    VALUES($1,$2,NOW(),$3,$4) RETURNING *`,[id,uid,optional(b.reason),s.late ? 'late_penalty' : 'free']);
  const close = instructor || s.session_type === 'individual' || people.length <= rules.GROUP_MIN_PARTICIPANTS;
  if (close) await tx.query("UPDATE teaching_session SET session_status='cancelled' WHERE session_id=$1",[id]);
  await tx.query(`UPDATE session_participant SET participation_status='cancelled'
    WHERE session_id=$1 AND ($2 OR learner_user_id=$3)`,[id,close,uid]);
  const targets = instructor ? people.map(p => p.learner_user_id) : [s.instructor_user_id];
  const penalties = s.late ? targets.map(to => ({ from:uid,to,amount:rules.LATE_CANCELLATION_PENALTY_CREDITS,
    type:'CANCELLATION_PENALTY',cancellation:c.cancellation_id })) : [];
  const remaining = people.filter(p => p.learner_user_id !== uid);
  if (!close && s.instructor_confirmed_at && remaining.every(p => p.learner_confirmed_at)) {
    await complete(tx,s,remaining,penalties);
  } else if (penalties.length) {
    await settle(tx,penalties);
  }
  return c;
}));

router.post('/sessions/:id/reviews',route('user',async ({ id,uid,b }) => {
  const rating = int(b.rating,rules.RATING_MIN,rules.RATING_MAX);
  const { result } = await one(db,'CALL submit_review($1,$2,$3,$4,NULL,$5,$6)',
    [id,uid,rating,optional(b.comment),rules.RATING_MIN,rules.RATING_MAX],{ redactParams:[3] });
  return result;
},201));
module.exports = router;

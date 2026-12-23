const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { db } = require('../src/config');
assert.ok(process.env.NODE_ENV === 'test' && db.database === 'skillswap_test'
  && db.user === 'tester' && db.host === '127.0.0.1', 'Use isolated tests/run.ps1');
const { pool, audit, query } = require('../src/db');
const app = require('../src/app');
const password = randomUUID();
let server, base, admin, teacher, a, b, c, listing, invited;
const delayed = process.env.REFERRAL_TRIGGER === 'on_first_completed_session';

before(async () => {
  const { rows:[info] } = await pool.query('SELECT current_database() AS name,current_user AS role');
  assert.deepEqual(info,{ name:'skillswap_test',role:'tester' });
  server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});
after(async () => {
  server?.close();
  await Promise.all([pool.end(),audit.end()]);
});

async function api(path,user,body,status=200,method=body ? 'POST' : 'GET') {
  const headers = { 'Content-Type':'application/json' };
  if (user) headers.Authorization = 'Bearer ' + user.token;
  const response = await fetch(base+path,{ method,headers,body:JSON.stringify(body) });
  const data = await response.json();
  assert.equal(response.status,status,path + ' ' + (data.error || response.status));
  assert.ok(!JSON.stringify(data).includes('"password_hash":'));
  return data;
}
const email = () => randomUUID()+'@ogr.deu.edu.tr';
const registration = () => ({ full_name:'Test User',email:email(),password,institution_id:1,membership_type:'student' });
async function member(extra={}) {
  const body = { ...registration(),...extra };
  const { user } = await api('/auth/register',null,body,201);
  const login = await api('/auth/login',null,{ email:user.email,password });
  assert.ok(login.token);
  return { ...user,token:login.token };
}
const wallet = user => api('/wallet',user);
const balance = async user => (await wallet(user)).balance;
const reason = { reason:'Integration test' };
async function accepted(user) {
  const r = await api('/listings/'+listing+'/requests',user,{},201);
  const path = '/requests/'+r.request_id;
  await api(path,user,{ status:'accepted' },403,'PATCH');
  await api(path,teacher,{ status:'accepted' },200,'PATCH');
  return r.request_id;
}
async function schedule(users,minutes=60,hours=5) {
  const request_ids = await Promise.all(users.map(accepted));
  const s = await api('/sessions',teacher,{ listing_id:listing,session_type:users.length===1?'individual':'group',
    request_ids,duration_minutes:minutes,meeting_details:'private-room',
    scheduled_at:new Date(Date.now()+hours*3600000).toISOString() },201);
  return '/sessions/'+s.session_id;
}

test('public endpoints, login, welcome, profile, access control',async () => {
  assert.equal((await api('/health')).database,'connected');
  assert.ok((await api('/categories')).some(row => row.parent_name));
  assert.equal((await api('/rules')).WELCOME_BONUS_CREDITS,120);
  assert.ok((await api('/institutions')).length);
  await api('/wallet',null,undefined,401);
  [admin,teacher,a,b,c] = await Promise.all(Array.from({length:5},() => member()));
  await pool.query("UPDATE user_account SET system_role='admin' WHERE user_id=$1",[admin.user_id]);
  const me = await api('/auth/me',teacher);
  assert.equal(me.affiliations[0].affiliation_status,'verified');
  assert.equal(me.balance,120);
  assert.equal((await wallet(teacher)).transactions[0].transaction_type,'WELCOME_BONUS');
  await api('/users/me',teacher,{ bio:'Test bio' },200,'PATCH');
  const profile = await api('/users/'+teacher.user_id);
  assert.equal(profile.email,undefined);
  assert.equal(profile.bio,'Test bio');
  assert.equal(profile.review_count,0);
  assert.equal(profile.average_rating,null);
  await api('/admin/query-logs',teacher,undefined,403);
  await api('/categories',admin,{ name:'Subcategory',parent_category_id:5 },201);
});

test('referral, pending affiliation, repeated verification',async () => {
  const body = registration();
  await api('/auth/register',null,{ ...body,inviter_email:body.email },422);
  invited = await member({ email:randomUUID()+'@example.org',inviter_user_id:admin.user_id });
  const pending = await api('/auth/me',invited);
  assert.equal(pending.balance,0);
  assert.equal(pending.pilot_eligible,false);
  const [aff] = pending.affiliations;
  const path = '/admin/affiliations/'+aff.affiliation_id+'/verify';
  await Promise.all([api(path,admin,reason),api(path,admin,reason)]);
  assert.equal((await api('/auth/me',invited)).pilot_eligible,true);
  assert.equal(await balance(invited),delayed ? 120 : 150);
  assert.equal(await balance(admin),delayed ? 120 : 150);
  assert.equal((await api('/referrals',invited))[0].referral_status,delayed ? 'pending' : 'rewarded');
});

test('individual settlement, privacy, quota and unique review',async () => {
  const l = await api('/listings',teacher,{ title:'Test lesson',description:'Sample',category_id:5,
    level:'beginner',session_duration_minutes:60,total_teaching_hours:10,offered_session_count:10,teaching_mode:'online' },201);
  listing = l.listing_id;
  assert.equal((await api('/listings?category_id=1&q=test%20lesson'))[0].listing_id,listing);
  await api('/listings/'+listing+'/requests',teacher,{},422);
  const path = await schedule([a]);
  await api(path,b,undefined,404);
  assert.equal((await api(path,a)).meeting_details,'private-room');
  await api(path+'/confirm',teacher,{});
  await Promise.all([api(path+'/confirm',a,{}),api(path+'/confirm',a,{})]);
  assert.equal(await balance(a),60);
  assert.equal(await balance(teacher),180);
  assert.equal((await api(path,a)).my_review,null);
  const review = await api(path+'/reviews',a,{ rating:5,comment:'Excellent lesson' },201);
  assert.equal(review.comment,'Excellent lesson');
  assert.equal(review.rating,5);
  assert.ok(review.review_id && Number.isFinite(Date.parse(review.created_at)));
  assert.equal((await api(path,a)).my_review.review_id,review.review_id);
  assert.equal((await api(path,teacher)).my_review,null);
  await api(path+'/reviews',a,{ rating:4 },409);
  const detail = await api('/listings/'+listing);
  assert.equal(detail.remaining_hours,9);
  assert.equal(detail.reviews.length,1);
});

test('ratings view matches public profile and both procedure calls are audited',async () => {
  const profile = await api('/users/'+teacher.user_id);
  assert.equal(profile.review_count,1);
  assert.equal(Number(profile.average_rating),5);
  const { rows } = await pool.query(`SELECT user_id,sql_text,params,executed_at FROM query_log
    WHERE success AND (sql_text LIKE 'CALL respond_to_request(%' OR sql_text LIKE 'CALL submit_review(%')`);
  assert.ok(rows.some(r => r.user_id === teacher.user_id && r.sql_text.startsWith('CALL respond_to_request')));
  const saved = rows.find(r => r.user_id === a.user_id && r.sql_text.startsWith('CALL submit_review'));
  assert.equal(JSON.parse(saved.params)[3],'[REDACTED]');
  assert.ok(rows.every(r => r.executed_at instanceof Date));
  const path = '/admin/query-logs?calls_only=true';
  const calls = await api(path,admin);
  assert.ok(calls.some(r => r.sql_text.startsWith('CALL respond_to_request')));
  assert.ok(calls.every(r => r.sql_text.startsWith('CALL ')));
  const reviews = await api(path+'&success=true&user_id='+a.user_id,admin);
  assert.ok(reviews.some(r => r.sql_text === saved.sql_text));
  assert.ok(reviews.every(r => r.user_id === a.user_id && r.success && r.sql_text.startsWith('CALL ')));
  await api('/admin/query-logs?calls_only=invalid',admin,undefined,400);
  await api(path,teacher,undefined,403);
});

test('group roster and three discounted transfers',async () => {
  const path = await schedule([a,b]);
  const request_id = await accepted(c);
  await api(path+'/participants',teacher,{ request_id });
  await api(path+'/participants',teacher,{ request_id },409);
  await Promise.all([teacher,a,b,c].map(u => api(path+'/confirm',u,{})));
  assert.deepEqual(await Promise.all([teacher,a,b,c].map(balance)),[315,15,75,75]);
  assert.equal((await api('/listings/'+listing)).remaining_sessions,8);
});

test('free and late cancellations with exclusive transaction context',async () => {
  const free = await api(await schedule([b])+'/cancel',b,reason);
  assert.equal(free.cancellation_type,'free');
  assert.equal(await balance(b),75);
  const late = await api(await schedule([b],60,1)+'/cancel',b,reason);
  assert.equal(late.cancellation_type,'late_penalty');
  const w = await wallet(b);
  assert.equal(w.balance,60);
  assert.equal(await balance(teacher),330);
  assert.equal(w.transactions[0].cancellation_id,late.cancellation_id);
  assert.equal(w.transactions[0].session_id,null);
  assert.equal(w.transactions[0].referral_id,null);
});

test('concurrent settlements cannot spend the same 60 credits',async () => {
  const paths = await Promise.all([schedule([b]),schedule([b])]);
  await Promise.all(paths.map(p => api(p+'/confirm',teacher,{})));
  const results = await Promise.all(paths.map(p => fetch(base+p+'/confirm',{
    method:'POST',headers:{ Authorization:'Bearer '+b.token }
  })));
  assert.deepEqual(results.map(r => r.status).sort(),[200,422]);
  assert.equal(await balance(b),0);
  assert.equal(await balance(teacher),390);
});

test('group departures, referral trigger and instructor penalties',async () => {
  const path = await schedule([invited,b,c]);
  for (const user of [teacher,invited,c]) await api(path+'/confirm',user,{});
  await api(path+'/cancel',b,reason);
  assert.equal((await api(path,teacher)).session_status,'completed');
  await api(path,b,undefined,404);
  assert.equal(await balance(invited),105);
  assert.equal(await balance(admin),150);
  const next = await schedule([invited,c],60,1);
  await api(next+'/cancel',teacher,reason);
  assert.equal(await balance(invited),120);
  assert.equal(await balance(c),45);
  assert.equal(await balance(teacher),450);
});

test('exhausted wallet, partial roster and listing capacity',async () => {
  const group = await schedule([a,b],60,1);
  await api(group+'/cancel',b,reason);
  assert.equal((await api(group,teacher)).session_status,'cancelled');
  assert.equal(await balance(b),0);
  assert.equal(await balance(teacher),450);
  const path = '/listings/'+listing;
  const detail = await api(path);
  const used = detail.offered_session_count-detail.remaining_sessions;
  await api(path,teacher,{ offered_session_count:used-1 },409,'PATCH');
  await api(path,teacher,{ offered_session_count:used },200,'PATCH');
  await api(path+'/requests',a,{},409);
  assert.equal((await api(path)).remaining_sessions,0);
});

test('disputes, adjustment and moderation with audit actions',async () => {
  const transaction_id = (await wallet(b)).transactions[0].transaction_id;
  const body = { transaction_id,description:'Refund requested' };
  await api('/disputes',a,body,403);
  const d = await api('/disputes',b,body,201);
  await api('/admin/disputes/'+d.dispute_id+'/resolve',admin,{ ...reason,adjustment_amount:10 });
  assert.equal(await balance(b),10);
  const path = '/admin/users/'+b.user_id;
  await api(path+'/suspend',admin,reason);
  await api('/wallet',b,undefined,403);
  await api('/auth/login',null,{ email:b.email,password },403);
  await api(path+'/unsuspend',admin,reason);
  await api('/admin/listings/'+listing+'/remove',admin,reason);
  await api('/listings/'+listing+'/status',teacher,{ status:'active' },409,'PATCH');
  const { rows } = await pool.query('SELECT * FROM admin_action WHERE admin_user_id=$1',[admin.user_id]);
  assert.ok(rows.some(r => r.target_listing_id === listing));
  assert.ok(rows.some(r => r.target_dispute_id === d.dispute_id));
  assert.equal(rows.filter(r => r.target_user_id === b.user_id).length,2);
});

require('./edges')({ api, pool, member, registration, balance, reason, password,
  context: () => ({ admin, teacher, a, b, c, invited, base }) });

test('audit insert outage preserves real SQL outcomes and emits parameter-free fallback records',async t => {
  const readOnly = await pool.connect();
  const records = [];
  const original = audit.query.bind(audit);
  const secret = randomUUID();
  try {
    // Only this test connection rejects writes. No schema or role changes.
    await readOnly.query('SET default_transaction_read_only = on');
    t.mock.method(console,'error',line => records.push(JSON.parse(line)));
    t.mock.method(audit,'query',(sql,params) => readOnly.query(sql,params));
    const health = await api('/health',null,undefined,503);
    assert.equal(health.database,'connected');
    assert.equal(health.query_log,'unavailable');
    assert.equal(health.audit_log,'unavailable');
    const created = await api('/disputes',a,{ description:secret },201);
    const insert = records.find(r => r.sql_text.startsWith('INSERT INTO dispute'));
    assert.equal(insert.user_id,a.user_id);
    assert.equal(insert.success,true);
    assert.equal(insert.row_count,1);
    const saved = await pool.query('SELECT dispute_id FROM dispute WHERE description=$1',[secret]);
    assert.deepEqual(saved.rows,[{ dispute_id:created.dispute_id }]);
    await assert.rejects(query('SELECT $1::int',[secret]),{ code:'22P02' });
    const failed = records.at(-1);
    assert.equal(failed.sql_error_code,'22P02');
    assert.equal(failed.success,false);
    assert.ok(records.every(r => r.event === 'query_log_write_failed' && r.audit_error_code === '25006'
      && Number.isFinite(Date.parse(r.executed_at)) && !('params' in r)));
    assert.ok(!JSON.stringify(records).includes(secret));
    // Once the audit connection recovers the next request gets a fresh context.
    audit.query.mock.mockImplementation(original);
    assert.deepEqual(await api('/health'),{ status:'ok',database:'connected',audit_log:'ok' });
  } finally {
    t.mock.restoreAll();
    readOnly.release(true);
  }
});

test('all persisted credit types use the right source and exclusive context',async () => {
  const { rows } = await pool.query(`SELECT transaction_type,
    source_account_id IS NOT NULL AS transfer, session_id IS NOT NULL AS lesson,
    referral_id IS NOT NULL AS referral, cancellation_id IS NOT NULL AS penalty
    FROM credit_transaction GROUP BY 1,2,3,4,5 ORDER BY 1`);
  assert.deepEqual(rows.map(r => Object.values(r)),[
    ['ADMIN_ADJUSTMENT',false,false,false,false],
    ['CANCELLATION_PENALTY',true,false,false,true],
    ['LESSON_PAYMENT',true,true,false,false],
    ['REFERRAL_BONUS',false,false,true,false],
    ['WELCOME_BONUS',false,false,false,false],
  ]);
});

test('audit redaction, timestamps, actor and global ledger reconciliation',async () => {
  await query('SELECT $1::text,$2::text,$3::text',[password,a.token,'$2y$10$sample'],{ redactParams:[0] });
  const logs = await api('/admin/query-logs?success=true&limit=3&user_id='+a.user_id,admin);
  assert.equal(logs.length,3);
  assert.ok(logs.every(l => l.user_id === a.user_id && l.sql_text && l.executed_at));
  const { rows } = await pool.query('SELECT params FROM query_log WHERE params IS NOT NULL');
  const text = JSON.stringify(rows);
  assert.ok(text.includes('[REDACTED]') && !text.includes(password) && !text.includes('private-room'));
  assert.ok(!/\$2[aby]\$|eyJ[\w-]+\.[\w-]+\.[\w-]+/.test(text));
  const diff = await pool.query(`SELECT a.user_id FROM credit_account a LEFT JOIN credit_transaction t
    ON a.credit_account_id IN (t.source_account_id,t.destination_account_id)
    GROUP BY a.credit_account_id HAVING a.balance < 0 OR a.balance <>
      COALESCE(SUM(CASE WHEN destination_account_id=a.credit_account_id THEN amount ELSE -amount END),0)`);
  assert.deepEqual(diff.rows,[]);
});

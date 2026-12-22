// node:test runs each file in a separate process. Exercise production settings
// with the same isolated network and temporary database as the demo tests.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { spawnSync } = require('node:child_process');
const jwt = require('jsonwebtoken');

assert.equal(process.env.NODE_ENV,'test','Use isolated tests/run.ps1');
const origin = 'https://app.example.org';
Object.assign(process.env,{
  NODE_ENV:'production', JWT_SECRET:randomUUID(), JWT_EXPIRES_IN:'3600',
  CORS_ORIGIN:origin, AUTO_VERIFY_DEU_EMAIL:'true'
});
const { db, jwtSecret } = require('../src/config');
assert.ok(db.database === 'skillswap_test' && db.user === 'tester' && db.host === '127.0.0.1');
const { pool, audit } = require('../src/db');
const app = require('../src/app');
let server, base;

before(async () => {
  server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  base = 'http://127.0.0.1:'+server.address().port+'/api';
});
after(async () => {
  server?.close();
  await Promise.all([pool.end(),audit.end()]);
});

test('production refuses missing JWT secret, malformed expiry and inconsistent group limits',() => {
  for (const [settings,expected] of [
    [{ JWT_SECRET:'' },/JWT_SECRET required/],
    [{ JWT_EXPIRES_IN:'oops' },/Invalid JWT_EXPIRES_IN/],
    [{ PILOT_ELIGIBLE_INSTITUTION_IDS:'' },/Invalid policy: PILOT_ELIGIBLE_INSTITUTION_IDS/],
    [{ PILOT_ELIGIBLE_INSTITUTION_IDS:'1,2x' },/Invalid policy: PILOT_ELIGIBLE_INSTITUTION_IDS/],
    [{ GROUP_MAX_PARTICIPANTS:'1' },/Invalid policy: group size/]
  ]) {
    const result = spawnSync(process.execPath,['-e',"require('./src/app')"],{
      encoding:'utf8',env:{ ...process.env,...settings }
    });
    assert.notEqual(result.status,0);
    assert.match(result.stderr,expected);
  }
});

test('production CORS restricts the response origin and disables domain verification',async () => {
  for (const site of [origin,'https://elsewhere.example.org']) {
    const r = await fetch(base+'/rules',{ headers:{ Origin:site } });
    assert.equal(r.headers.get('access-control-allow-origin'),site === origin ? site : null);
    assert.equal((await r.json()).AUTO_VERIFY_DEU_EMAIL,false);
  }
  const body = { email:randomUUID()+'@ogr.deu.edu.tr',password:randomUUID(),
    full_name:'Production fixture',membership_type:'student',institution_id:1 };
  const post = path => fetch(base+path,{ method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body) });
  const created = await post('/auth/register');
  assert.equal(created.status,201);
  const { user } = await created.json();
  assert.equal(user.verification_status,'pending');
  const { token } = await (await post('/auth/login')).json();
  const claims = jwt.verify(token,jwtSecret);
  assert.equal(claims.exp-claims.iat,3600);
  const me = await fetch(base+'/auth/me',{ headers:{ Authorization:'Bearer '+token } });
  assert.equal((await me.json()).balance,0);
});

test('production rejects early attendance without mutating the scheduled lesson',async () => {
  const { rows:[lesson] } = await pool.query(`WITH fixture AS (
    INSERT INTO teaching_session(listing_id,session_type,scheduled_at,duration_minutes,session_status)
    VALUES(1,'individual',NOW()+interval '1 day',60,'scheduled') RETURNING session_id,listing_id
  ) SELECT session_id,instructor_user_id FROM fixture JOIN teaching_listing USING(listing_id)`);
  const token = jwt.sign({ sub:String(lesson.instructor_user_id) },jwtSecret,{ expiresIn:'1m' });
  const response = await fetch(base+'/sessions/'+lesson.session_id+'/confirm',{
    method:'POST', headers:{ Authorization:'Bearer '+token }
  });
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,'Lesson has not ended');
  const { rows:[state] } = await pool.query('SELECT instructor_confirmed_at FROM teaching_session WHERE session_id=$1',[lesson.session_id]);
  assert.equal(state.instructor_confirmed_at,null);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../src/config');

module.exports = function edges({ api, pool, member, registration, balance, reason, password, context }) {
  const defaults = {
    title: 'Boundary lesson', description: 'Sample', category_id: 12, level: 'advanced',
    session_duration_minutes: 30, total_teaching_hours: 5, offered_session_count: 8, teaching_mode: 'hybrid'
  };
  async function listing(values = {}) {
    return (await api('/listings', context().teacher, { ...defaults, ...values }, 201)).listing_id;
  }
  async function request(id, user, accept = true) {
    const { request_id } = await api('/listings/'+id+'/requests', user, {}, 201);
    if (accept) await api('/requests/'+request_id, context().teacher, { status:'accepted' }, 200, 'PATCH');
    return request_id;
  }
  function session(id, ids, values = {}) {
    return { listing_id:id, request_ids:ids, session_type:ids.length > 1 ? 'group' : 'individual',
      scheduled_at:new Date(Date.now()+14400000).toISOString(), meeting_details:'private-room', ...values };
  }
  async function create(id, users, values) {
    const ids = await Promise.all(users.map(user => request(id,user)));
    return api('/sessions',context().teacher,session(id,ids,values),201);
  }
  async function postStatus(path,user,body) {
    const response = await fetch(context().base+path,{
      method:'POST', headers:{ Authorization:'Bearer '+user.token, 'Content-Type':'application/json' },
      body:JSON.stringify(body)
    });
    await response.json();
    return response.status;
  }

  const expanded = process.env.PILOT_ELIGIBLE_INSTITUTION_IDS === '1,2';

  test('institutions and public rules expose the active pilot scope',async () => {
    const schools = await api('/institutions');
    assert.equal(schools.find(s => s.institution_id === 1).pilot_eligible,true);
    assert.equal(schools.find(s => s.institution_id === 2).pilot_eligible,expanded);
    assert.deepEqual((await api('/rules')).PILOT_ELIGIBLE_INSTITUTION_IDS,expanded ? [1,2] : [1]);
  });

  if (!expanded) {
    test('non-pilot registration is rejected before account, affiliation or wallet writes',async () => {
      const body = { ...registration(),institution_id:2 };
      const result = await api('/auth/register',null,body,403);
      assert.match(result.error,/pilot/);
      const existing = await pool.query('SELECT user_id FROM user_account WHERE email=$1',[body.email]);
      assert.equal(existing.rowCount,0);
      const orphans = await pool.query(`SELECT user_id FROM affiliation LEFT JOIN user_account USING(user_id)
        WHERE user_account.user_id IS NULL UNION SELECT user_id FROM credit_account
        LEFT JOIN user_account USING(user_id) WHERE user_account.user_id IS NULL`);
      assert.equal(orphans.rowCount,0);
    });

    test('verified Ege-only seed identity cannot use a previously issued token',async () => {
      const outside = { token:jwt.sign({ sub:'8' },jwtSecret,{ expiresIn:'1m' }) };
      await api('/wallet',outside,undefined,403);
      await api('/listings',outside,defaults,403);
      await api('/listings/1/requests',outside,{},403);
      await api('/sessions',outside,{},403);
      await api('/sessions/8/confirm',outside,{},403);
      await api('/sessions/8/reviews',outside,{ rating:5 },403);
      await api('/admin/actions',outside,undefined,403);
      await api('/auth/register',null,{ ...registration(),inviter_user_id:8 },422);
    });

    test('multi-affiliation requires a verified in-scope row, not just an eligible pending row',async () => {
      const { admin,teacher } = context();
      const learner = await member();
      const id = await listing();
      const req = await request(id,learner);
      const offer = await api('/listings',learner,defaults,201);
      await pool.query(`INSERT INTO affiliation(user_id,institution_id,membership_type,affiliation_status,verified_at)
        VALUES($1,2,'student','verified',NOW())`,[learner.user_id]);
      assert.equal((await api('/auth/me',learner)).pilot_eligible,true);
      await api('/listings',learner,defaults,201);
      const { rows:[deu] } = await pool.query(`UPDATE affiliation SET affiliation_status='pending',verified_at=NULL
        WHERE user_id=$1 AND institution_id=1 RETURNING affiliation_id`,[learner.user_id]);
      assert.equal((await api('/auth/me',learner)).pilot_eligible,false);
      await api('/wallet',learner,undefined,403);
      await api('/listings/'+offer.listing_id,null,undefined,404);
      assert.deepEqual(await api('/listings?instructor_user_id='+learner.user_id),[]);
      await api('/sessions',teacher,session(id,[req]),409);
      await api('/admin/affiliations/'+deu.affiliation_id+'/verify',admin,reason);
      assert.equal(await balance(learner),120);
      await api('/sessions',teacher,session(id,[req]),201);
    });

    test('out-of-scope admin verification and login leave test accounts and ledger unchanged',async () => {
      const { admin } = context();
      const user = await member({ email:'pilot-check@example.org' });
      const { rows:[aff] } = await pool.query(`UPDATE affiliation SET institution_id=2 WHERE user_id=$1
        RETURNING affiliation_id`,[user.user_id]);
      await api('/auth/login',null,{ email:user.email,password },403);
      await api('/admin/affiliations/'+aff.affiliation_id+'/verify',admin,reason,403);
      const { rows:[state] } = await pool.query(`SELECT verification_status,affiliation_status,balance,
        EXISTS(SELECT 1 FROM admin_action WHERE target_user_id=$1) AS acted,
        EXISTS(SELECT 1 FROM credit_transaction WHERE destination_account_id=w.credit_account_id) AS paid
        FROM user_account JOIN affiliation USING(user_id) JOIN credit_account w USING(user_id)
        WHERE user_id=$1`,[user.user_id]);
      assert.deepEqual(state,{ verification_status:'pending',affiliation_status:'pending',balance:0,acted:false,paid:false });
    });

    test('an earlier confirmation cannot debit a wallet after its owner leaves the pilot',async () => {
      const { teacher } = context();
      const learner = await member();
      const s = await create(await listing(),[learner]);
      const path = '/sessions/'+s.session_id+'/confirm';
      await api(path,learner,{});
      await pool.query('UPDATE affiliation SET institution_id=2 WHERE user_id=$1',[learner.user_id]);
      const prior = await balance(teacher);
      await api(path,teacher,{},409);
      assert.equal(await balance(teacher),prior);
      const { rows:[state] } = await pool.query(`SELECT session_status,instructor_confirmed_at,
        (SELECT balance FROM credit_account WHERE user_id=$2) AS balance,
        EXISTS(SELECT 1 FROM credit_transaction WHERE session_id=$1) AS paid
        FROM teaching_session WHERE session_id=$1`,[s.session_id,learner.user_id]);
      assert.deepEqual(state,{ session_status:'scheduled',instructor_confirmed_at:null,balance:120,paid:false });
      const logs = await api('/admin/query-logs?user_id='+teacher.user_id+'&limit=30',context().admin);
      const rollback = logs.findIndex(row => row.sql_text === 'ROLLBACK');
      assert.ok(rollback >= 0 && logs.slice(rollback+1).some(row => row.sql_text === 'BEGIN'));
    });

    test('an old referral outside pilot scope cannot issue a bonus or prevent an eligible lesson',async () => {
      const { admin,teacher } = context();
      const inviter = await member();
      const learner = await member({ email:'legacy-invite@example.org',inviter_user_id:inviter.user_id });
      const [aff] = (await api('/auth/me',learner)).affiliations;
      await pool.query('UPDATE affiliation SET institution_id=2 WHERE user_id=$1',[inviter.user_id]);
      await api('/admin/affiliations/'+aff.affiliation_id+'/verify',admin,reason);
      assert.equal(await balance(learner),120);
      const s = await create(await listing(),[learner]);
      for (const user of [learner,teacher]) await api('/sessions/'+s.session_id+'/confirm',user,{});
      assert.equal(await balance(learner),90);
      const [ref] = await api('/referrals',learner);
      assert.equal(ref.referral_status,'pending');
      assert.equal((await pool.query('SELECT 1 FROM credit_transaction WHERE referral_id=$1',[ref.referral_id])).rowCount,0);
    });
  } else {
    test('expanded scope allows Ege verification and enrollment without DEU auto-verification',async () => {
      const { admin,teacher } = context();
      const user = await member({ institution_id:2 });
      const me = await api('/auth/me',user);
      assert.equal(me.pilot_eligible,false);
      await api('/listings',user,defaults,403);
      await api('/admin/affiliations/'+me.affiliations[0].affiliation_id+'/verify',admin,reason);
      assert.equal(await balance(user),120);
      await api('/listings',user,defaults,201);
      const s = await create(await listing(),[user]);
      for (const actor of [teacher,user]) await api('/sessions/'+s.session_id+'/confirm',actor,{});
      assert.equal(await balance(user),90);
    });
  }

  test('payout rechecks the inviter account without blocking verification or lesson completion',async () => {
    const { admin,teacher } = context();
    for (const change of ["account_status='suspended'","verification_status='pending'"]) {
      const inviter = await member();
      const learner = await member({ email:registration().email.replace('@ogr.deu.edu.tr','@example.org'),
        inviter_user_id:inviter.user_id });
      const [aff] = (await api('/auth/me',learner)).affiliations;
      await pool.query('UPDATE user_account SET '+change+' WHERE user_id=$1',[inviter.user_id]);
      await api('/admin/affiliations/'+aff.affiliation_id+'/verify',admin,reason);
      assert.equal(await balance(learner),120);
      const s = await create(await listing(),[learner]);
      for (const user of [learner,teacher]) await api('/sessions/'+s.session_id+'/confirm',user,{});
      assert.equal(await balance(learner),90);
      const [ref] = await api('/referrals',learner);
      assert.equal(ref.referral_status,'pending');
      assert.equal((await pool.query('SELECT 1 FROM credit_transaction WHERE referral_id=$1',[ref.referral_id])).rowCount,0);
    }
  });

  test('inactive or unverified inviters cannot register new referrals',async () => {
    const { admin } = context();
    const user = await member();
    await api('/admin/users/'+user.user_id+'/suspend',admin,reason);
    const pending = await member({ email:'pending-inviter@example.org' });
    for (const inviter of [user,pending]) {
      const body = { ...registration(),inviter_email:inviter.email };
      await api('/auth/register',null,body,422);
      assert.equal((await pool.query('SELECT 1 FROM user_account WHERE email=$1',[body.email])).rowCount,0);
    }
  });

  test('signed, invalid, expired and deactivated identities; profile privacy',async () => {
    const { admin,a,b } = context();
    const sub = String(a.user_id);
    const expired = jwt.sign({ sub },jwtSecret,{ expiresIn:-1 });
    const invalid = jwt.sign({ sub },'different-test-secret');
    for (const token of [expired,invalid,'malformed']) await api('/auth/me',{ token },undefined,401);
    const renewed = await api('/auth/login',{ token:expired },{ email:a.email,password });
    assert.equal(jwt.verify(renewed.token,jwtSecret).sub,sub);
    await api('/auth/login',null,{ email:a.email,password:'incorrect-password' },401);
    const path = '/users/'+a.user_id;
    for (const viewer of [null,b]) assert.equal((await api(path,viewer)).email,undefined);
    for (const viewer of [admin,a]) assert.equal((await api(path,viewer)).email,a.email);
    const inactive = await member();
    await pool.query("UPDATE user_account SET account_status='deactivated' WHERE user_id=$1",[inactive.user_id]);
    await api('/auth/me',inactive,undefined,403);
    await api('/auth/login',null,{ email:inactive.email,password },403);
  });

  test('registration rollback, normalization, rejected privilege fields and pending restrictions',async () => {
    const body = { ...registration(),email:'pending@example.org',system_role:'admin',verification_status:'verified' };
    await api('/auth/register',null,{ ...body,inviter_user_id:2147483647 },404);
    assert.equal((await pool.query('SELECT 1 FROM user_account WHERE email=$1',[body.email])).rowCount,0);
    const user = await member(body);
    assert.equal(user.system_role,'member');
    assert.equal(user.verification_status,'pending');
    assert.equal((await api('/auth/me',user)).balance,0);
    for (const path of ['/wallet','/notifications','/sessions','/requests','/referrals','/disputes']) {
      await api(path,user,undefined,403);
    }
    assert.deepEqual((await api('/users/'+user.user_id)).affiliations,[]);
    await api('/auth/register',null,{ ...body,email:body.email.toUpperCase() },409);
    await api('/auth/register',null,{ ...body,password:'ü'.repeat(37) },400);
    await api('/auth/register',null,{ ...body,email:'..@ogr.deu.edu.tr' },400);
    await api('/users/me',user,{ bio:'test' },403,'PATCH');
    await api('/users/me',context().a,{ bio:'test',system_role:'admin' },400,'PATCH');
    await api('/listings',user,defaults,403);
    await api('/listings/1/requests',user,{},403);
    await api('/sessions',user,{},403);
  });

  test('administrative endpoints deny anonymous, member and suspended identities',async () => {
    const { admin,a } = context();
    const user = await member();
    const path = '/admin/users/'+user.user_id;
    await api('/admin/users/'+admin.user_id+'/suspend',admin,reason,409);
    await api(path+'/suspend',admin,reason);
    for (const [actor,code] of [[null,401],[a,403],[user,403]]) {
      for (const target of ['/categories','/admin/affiliations/1/verify','/admin/users/1/suspend',
        '/admin/users/1/unsuspend','/admin/listings/1/remove','/admin/disputes/1/review','/admin/disputes/1/resolve']) {
        await api(target,actor,reason,code);
      }
      await api('/admin/query-logs',actor,undefined,code);
      await api('/admin/actions',actor,undefined,code);
      await api('/admin/users',actor,undefined,code);
      await api('/admin/affiliations',actor,undefined,code);
    }
    await api('/notifications',user,undefined,403);
    await api(path+'/unsuspend',admin,reason);
    await api('/auth/me',user);
  });

  test('admin directories expose only workflow fields and stable pages for pending applications',async () => {
    const { admin } = context();
    const applicant = await member({ email:'directory-applicant@example.org' });
    const [aff] = (await api('/auth/me',applicant)).affiliations;
    for (const [path,fields] of [
      ['/admin/users',['user_id','full_name','account_status','verification_status','system_role']],
      ['/admin/affiliations',['affiliation_id','user_id','full_name','institution_id','institution_name',
        'membership_type','affiliation_status','pilot_eligible']]
    ]) {
      await api(path,applicant,undefined,403);
      const first = await api(path+'?limit=2',admin);
      assert.equal(first.length,2);
      assert.deepEqual(await api(path+'?limit=1&offset=1',admin),first.slice(1));
      for (const row of first) assert.deepEqual(Object.keys(row).sort(),fields.sort());
      assert.equal(first[0].user_id,applicant.user_id);
      if (path.endsWith('affiliations')) {
        assert.equal(first[0].affiliation_id,aff.affiliation_id);
        assert.equal(first[0].affiliation_status,'pending');
        assert.equal(first[0].pilot_eligible,true);
      } else assert.equal(first[0].verification_status,'pending');
      await api(path+'?limit=101',admin,undefined,400);
      await api(path+'?offset=-1',admin,undefined,400);
    }
  });

  test('draft visibility and owner controls',async () => {
    const { admin,teacher,a } = context();
    const id = await listing({ listing_status:'draft' });
    const path = '/listings/'+id;
    for (const user of [null,a]) {
      assert.ok(!(await api('/listings?status=draft',user)).some(l => l.listing_id === id));
      await api(path,user,undefined,404);
    }
    for (const user of [teacher,admin]) await api(path,user);
    await api(path,a,{ title:'unrelated' },403,'PATCH');
    await api(path+'/status',teacher,{ status:'removed' },400,'PATCH');
    await api(path+'/status',teacher,{ status:'active' },200,'PATCH');
    await api(path,teacher,{ instructor_user_id:a.user_id },400,'PATCH');
  });

  test('suspended learners cannot be enrolled via old requests',async () => {
    const { admin,teacher } = context();
    const user = await member();
    const id = await listing();
    const req = await request(id,user);
    await api('/admin/users/'+user.user_id+'/suspend',admin,reason);
    await api('/sessions',teacher,session(id,[req]),409);
    assert.equal((await api('/listings/'+id)).remaining_sessions,8);
  });

  test('suspended instructor listings reject new requests',async () => {
    const { admin,a } = context();
    const owner = await member();
    const { listing_id } = await api('/listings',owner,defaults,201);
    await api('/admin/users/'+owner.user_id+'/suspend',admin,reason);
    await api('/listings/'+listing_id+'/requests',a,{},409);
    await api('/listings/'+listing_id,null,undefined,404);
    assert.deepEqual(await api('/listings?instructor_user_id='+owner.user_id),[]);
  });

  test('removed listing cannot recruit or accept pending requests',async () => {
    const { admin,teacher,a,b,c } = context();
    const id = await listing();
    const { session_id } = await create(id,[a,b]);
    const req = await request(id,c);
    const pending = await request(id,c,false);
    const before = (await api('/notifications',teacher)).pending_request_count;
    await api('/admin/listings/'+id+'/remove',admin,reason);
    assert.equal((await api('/notifications',teacher)).pending_request_count,before-1);
    await api('/admin/listings/'+id+'/remove',admin,reason,409);
    await api('/sessions/'+session_id+'/participants',teacher,{ request_id:req },409);
    await api('/requests/'+pending,teacher,{ status:'accepted' },409,'PATCH');
    await api('/listings/'+id+'/requests',c,{},409);
  });

  test('invalid calendar dates and past scheduling cannot create instant late penalties',async () => {
    const { teacher,a } = context();
    const id = await listing();
    const req = await request(id,a);
    for (const scheduled_at of ['2099-02-30T10:00:00Z','2099-01-01T12:00','2000-01-01T12:00:00Z']) {
      await api('/sessions',teacher,session(id,[req],{ scheduled_at }),400);
    }
    assert.equal((await api('/listings/'+id)).remaining_sessions,8);
  });

  test('request state machine and role filters',async () => {
    const { teacher,a,b } = context();
    const id = await listing();
    for (const [status,user] of [['withdrawn',a],['rejected',teacher]]) {
      const req = await request(id,a,false);
      const path = '/requests/'+req;
      await api(path,b,{ status },403,'PATCH');
      const result = await api(path,user,{ status },200,'PATCH');
      assert.ok(result.responded_at);
      await api(path,teacher,{ status:'accepted' },409,'PATCH');
      for (const [actor,role,visible] of [[a,'learner',true],[teacher,'instructor',true],[a,'instructor',false],[b,'all',false]]) {
        const list = await api('/requests?role='+role+'&status='+status,actor);
        assert.equal(list.some(r => r.request_id === req),visible);
      }
    }
  });

  test('two concurrent decisions cannot replace each other',async () => {
    const { teacher,a,base } = context();
    const id = await request(await listing(),a,false);
    const decide = async status => {
      const response = await fetch(base+'/requests/'+id,{
        method:'PATCH',headers:{ Authorization:'Bearer '+teacher.token,'Content-Type':'application/json' },
        body:JSON.stringify({ status })
      });
      return { code:response.status, data:await response.json(), status };
    };
    const results = await Promise.all([decide('accepted'),decide('rejected')]);
    assert.deepEqual(results.map(r => r.code).sort(),[200,409]);
    assert.equal(results.find(r => r.code === 409).data.error,'Already answered');
    const winner = results.find(r => r.code === 200);
    assert.equal(winner.data.request_status,winner.status);
    const { rows:[saved] } = await pool.query('SELECT * FROM learning_request WHERE request_id=$1',[id]);
    assert.equal(saved.request_status,winner.status);
    assert.ok(saved.responded_at);
  });

  test('category filters and invalid or concurrent reparenting',async () => {
    const { teacher,admin } = context();
    const id = await listing();
    const filter = '/listings?category_id=4&level=advanced&teaching_mode=hybrid&q=Boundary&limit=1&instructor_user_id='+teacher.user_id;
    assert.equal((await api(filter))[0].listing_id,id);
    assert.ok(!(await api('/listings?category_id=1')).some(l => l.listing_id === id));
    await api('/categories',admin,{ name:'Missing',parent_category_id:2147483647 },404);
    const first = await api('/categories',admin,{ name:'First' },201);
    const second = await api('/categories',admin,{ name:'Second',parent_category_id:first.category_id },201);
    const third = await api('/categories',admin,{ name:'Third',parent_category_id:second.category_id },201);
    const reparent = (child,parent) => pool.query('UPDATE skill_category SET parent_category_id=$1 WHERE category_id=$2',
      [parent.category_id,child.category_id]);
    await assert.rejects(reparent(first,third),{ code:'23514',constraint:'category_acyclic' });
    assert.deepEqual(await api('/listings?category_id='+first.category_id),[]);
    const other = await api('/categories',admin,{ name:'Other root' },201);
    const changes = await Promise.allSettled([reparent(first,other),reparent(other,first)]);
    assert.equal(changes.filter(change => change.status === 'fulfilled').length,1);
    assert.ok(['23514','40P01'].includes(changes.find(change => change.status === 'rejected').reason.code));
  });

  test('meeting privacy and review eligibility, range and simultaneous submissions',async () => {
    const { admin,teacher,a,invited } = context();
    const id = await listing();
    const { session_id } = await create(id,[invited]);
    const path = '/sessions/'+session_id;
    await api(path,null,undefined,401);
    await api(path,a,undefined,404);
    assert.ok(!(await api('/sessions',a)).some(s => s.session_id === session_id));
    for (const actor of [teacher,admin,invited]) assert.equal((await api(path,actor)).meeting_details,'private-room');
    for (const action of ['confirm','cancel','participants']) await api(path+'/'+action,a,{},403);
    await api(path+'/reviews',invited,{ rating:5 },403);
    await api(path+'/confirm',invited,{});
    await api(path+'/reviews',invited,{ rating:5 },403);
    await api(path+'/confirm',teacher,{});
    for (const actor of [a,teacher,admin]) await api(path+'/reviews',actor,{ rating:4 },403);
    for (const rating of [0,6,1.5]) await api(path+'/reviews',invited,{ rating },400);
    const results = await Promise.all([1,5].map(rating => postStatus(path+'/reviews',invited,{ rating })));
    assert.deepEqual(results.sort(),[201,409]);
    assert.equal((await api('/listings/'+id)).reviews.length,1);
  });

  test('wrong listing, duplicate learner, group bounds and attempted request reuse roll back',async () => {
    const { teacher,a,b } = context();
    const id = await listing();
    const first = await request(id,a);
    const duplicate = await request(id,a);
    const pending = await request(id,b,false);
    const other = await request(await listing(),b);
    for (const ids of [[first],[first,first],[first,duplicate],[first,pending],[first,other],Array(11).fill(first)]) {
      await api('/sessions',teacher,session(id,ids,{ session_type:'group' }),422);
    }
    await api('/sessions',teacher,session(id,[first],{ duration_minutes:29 }),400);
    await api('/sessions',b,session(id,[first]),403);
    assert.equal((await api('/listings/'+id)).remaining_sessions,8);
    const results = await Promise.all([1,2].map(() => postStatus('/sessions',teacher,session(id,[first]))));
    assert.deepEqual(results.sort(),[201,409]);
    assert.equal((await api('/listings/'+id)).remaining_sessions,7);
  });

  test('competing schedules reserve the last half hour once and free cancellation releases it',async () => {
    const { teacher,a,b } = context();
    const id = await listing({ total_teaching_hours:0.5 });
    const ids = await Promise.all([a,b].map(user => request(id,user)));
    const results = await Promise.all(ids.map(req => postStatus('/sessions',teacher,session(id,[req]))));
    assert.deepEqual(results.sort(),[201,409]);
    assert.equal((await api('/listings/'+id)).remaining_hours,0);
    const [s] = (await api('/sessions',teacher)).filter(s => s.listing_id === id);
    const before = await balance(teacher);
    const path = '/sessions/'+s.session_id+'/cancel';
    await api(path,teacher,[],400);
    const outcomes = await Promise.all([1,2].map(() => postStatus(path,teacher,reason)));
    assert.deepEqual(outcomes.sort(),[200,409]);
    assert.equal(await balance(teacher),before);
    assert.equal((await api('/listings/'+id)).remaining_hours,0.5);
    const { rows } = await pool.query(`SELECT c.cancellation_type,t.amount FROM cancellation c
      LEFT JOIN credit_transaction t USING(cancellation_id) WHERE c.session_id=$1`,[s.session_id]);
    assert.deepEqual(rows,[{ cancellation_type:'free',amount:null }]);
  });

  test('cancelled requests stay used and only a new request can be scheduled',async () => {
    const { teacher,a } = context();
    const id = await listing();
    const usedRequest = await request(id,a);
    const requests = () => api('/requests?role=instructor&status=accepted',teacher);
    const accepted = (await requests()).find(r => r.request_id === usedRequest);
    assert.equal(accepted.request_used,false);
    assert.equal(accepted.session_duration_minutes,defaults.session_duration_minutes);
    const s = await api('/sessions',teacher,session(id,[usedRequest]),201);
    await api('/sessions/'+s.session_id+'/cancel',teacher,reason);
    assert.equal((await requests()).find(r => r.request_id === usedRequest).request_used,true);
    await api('/sessions',teacher,session(id,[usedRequest]),409);

    const freshRequest = await request(id,a);
    const next = await api('/sessions',teacher,session(id,[freshRequest]),201);
    const anotherRequest = await request(id,a);
    const insert = (sessionId,requestId) => pool.query(`INSERT INTO session_participant
      (session_id,learner_user_id,request_id,participation_status,joined_at)
      VALUES ($1,$2,$3,'enrolled',NOW())`,[sessionId,a.user_id,requestId]);
    await assert.rejects(insert(next.session_id,anotherRequest),
      { code:'23505',constraint:'uq_session_participant_learner' });
    const empty = await pool.query(`INSERT INTO teaching_session
      (listing_id,session_type,scheduled_at,duration_minutes,session_status)
      VALUES ($1,'individual',$2,30,'scheduled') RETURNING session_id`,[id,session(id,[usedRequest]).scheduled_at]);
    try {
      await assert.rejects(insert(empty.rows[0].session_id,usedRequest),
        { code:'23505',constraint:'uq_session_participant_request' });
    } finally {
      await pool.query('DELETE FROM teaching_session WHERE session_id=$1',[empty.rows[0].session_id]);
    }
  });

  test('group insufficiency rolls back every transfer, final confirmation and pending rewards',async () => {
    const { teacher,b,admin } = context();
    const funded = await member({ inviter_email:admin.email });
    const before = await Promise.all([teacher,funded,b,admin].map(balance));
    const ref = await api('/referrals',funded);
    const s = await create(await listing(),[funded,b]);
    const path = '/sessions/'+s.session_id;
    await api(path+'/confirm',teacher,{});
    await api(path+'/confirm',funded,{});
    await api(path+'/confirm',b,{},422);
    const state = await api(path,teacher);
    assert.equal(state.session_status,'scheduled');
    assert.equal(state.participants.find(p => p.learner_user_id === b.user_id).learner_confirmed_at,null);
    assert.deepEqual(await Promise.all([teacher,funded,b,admin].map(balance)),before);
    assert.deepEqual(await api('/referrals',funded),ref);
    assert.equal((await pool.query('SELECT 1 FROM credit_transaction WHERE session_id=$1',[s.session_id])).rowCount,0);
  });

  test('partial late penalty, duplicate cancellation and wallet page direction',async () => {
    const { teacher,b } = context();
    const s = await create(await listing(),[b],{ scheduled_at:new Date(Date.now()+3600000).toISOString() });
    const before = await balance(teacher);
    assert.equal(await balance(b),10);
    const path = '/sessions/'+s.session_id;
    const cancellation = await api(path+'/cancel',b,reason);
    await api(path+'/cancel',b,reason,403);
    await api(path+'/reviews',b,{ rating:3 },403);
    const w = await api('/wallet?limit=1',b);
    assert.equal(w.balance,0);
    assert.equal(w.transactions.length,1);
    const [p] = w.transactions;
    assert.equal(p.direction,'outgoing');
    assert.equal(p.counterparty_name,teacher.full_name);
    assert.equal(p.cancellation_id,cancellation.cancellation_id);
    assert.equal(p.context_session_id,s.session_id);
    assert.equal(p.session_id,null);
    assert.equal(p.referral_id,null);
    assert.equal(p.amount,10);
    assert.equal(await balance(teacher),before+10);
    const next = await api('/wallet?limit=1&offset=1',b);
    assert.equal(next.transactions[0].direction,'incoming');
    await api('/wallet?limit=101',b,undefined,400);
    await api('/wallet?offset=-1',b,undefined,400);
  });

  test('confirmation vs late cancellation produces exactly one economic outcome',async () => {
    const { teacher,invited } = context();
    const s = await create(await listing(),[invited],{ scheduled_at:new Date(Date.now()+3600000).toISOString() });
    const path = '/sessions/'+s.session_id;
    await api(path+'/confirm',teacher,{});
    const prior = await balance(invited);
    const results = await Promise.all(['confirm','cancel'].map(action => postStatus(path+'/'+action,invited,reason)));
    assert.equal(results.filter(code => code === 200).length,1);
    const state = (await api(path,teacher)).session_status;
    assert.ok(['completed','cancelled'].includes(state));
    const { rows } = await pool.query(`SELECT t.transaction_type FROM credit_transaction t
      LEFT JOIN cancellation c USING(cancellation_id) WHERE t.session_id=$1 OR c.session_id=$1`,[s.session_id]);
    const completed = state === 'completed';
    assert.deepEqual(rows,[{ transaction_type:completed ? 'LESSON_PAYMENT' : 'CANCELLATION_PENALTY' }]);
    assert.equal(await balance(invited),prior-(completed ? 30 : 15));
  });

  test('only one review starts, failed resolution rolls back, and a closed dispute stays closed',async () => {
    const { admin } = context();
    const a = await member();
    const { dispute_id } = await api('/disputes',a,{ description:'Review workflow' },201);
    const path = '/admin/disputes/'+dispute_id;
    await api(path+'/review',admin,{},400);
    const reviews = await Promise.all([1,2].map(() => postStatus(path+'/review',admin,reason)));
    assert.deepEqual(reviews.sort(),[200,409]);
    const prior = await balance(a);
    // The ledger insert succeeds, then the resulting balance exceeds INTEGER.
    await api(path+'/resolve',admin,{ ...reason,adjustment_amount:2147483647 },422);
    const current = (await api('/disputes',a)).find(d => d.dispute_id === dispute_id);
    assert.equal(current.dispute_status,'under_review');
    assert.equal(current.resolved_at,null);
    assert.equal(await balance(a),prior);
    const resolved = await api(path+'/resolve',admin,{ ...reason,adjustment_amount:1 });
    assert.equal(resolved.dispute_status,'resolved');
    assert.ok(resolved.resolved_at);
    assert.equal(await balance(a),prior+1);
    await api(path+'/review',admin,reason,409);
    await api(path+'/resolve',admin,reason,409);
    const actions = await pool.query('SELECT action_type FROM admin_action WHERE target_dispute_id=$1 ORDER BY action_id',[dispute_id]);
    assert.deepEqual(actions.rows.map(r => r.action_type),['review_dispute','resolve_dispute']);
  });

  test('dispute privacy, dismissal and concurrent administrative credit adjustment',async () => {
    const { admin,a,b } = context();
    const open = () => api('/disputes',a,{ description:'Test resolution' },201);
    const { dispute_id } = await open();
    for (const viewer of [a,b,admin]) {
      const list = await api('/disputes',viewer);
      assert.equal(list.some(d => d.dispute_id === dispute_id),viewer !== b);
    }
    const path = '/admin/disputes/'+dispute_id+'/resolve';
    const prior = await balance(a);
    await api(path,admin,{ ...reason,status:'dismissed',adjustment_amount:5 },400);
    const results = await Promise.all([1,2].map(() => postStatus(path,admin,{ ...reason,adjustment_amount:5 })));
    assert.deepEqual(results.sort(),[200,409]);
    assert.equal(await balance(a),prior+5);
    const { rows } = await pool.query(`SELECT * FROM admin_action WHERE target_dispute_id=$1`,[dispute_id]);
    assert.equal(rows.length,1);
    assert.equal(rows[0].admin_user_id,admin.user_id);
    const second = await open();
    const dismissed = await api('/admin/disputes/'+second.dispute_id+'/resolve',admin,{ ...reason,status:'dismissed' });
    assert.ok(dismissed.resolved_at);
    assert.equal(dismissed.dispute_status,'dismissed');
    assert.equal(await balance(a),prior+5);
  });

  test('parallel authenticated SQL has the correct actor and failed statements omit secrets',async () => {
    const { a,b,admin } = context();
    const users = [a,b];
    const updates = users.map(u => 'audit-user-'+u.user_id);
    await Promise.all(users.map((user,i) => api('/users/me',user,{ bio:updates[i] },200,'PATCH')));
    for (const [index,user] of users.entries()) {
      const logs = await api('/admin/query-logs?success=true&limit=10&user_id='+user.user_id,admin);
      const record = logs.find(l => l.sql_text.startsWith('UPDATE user_account SET full_name'));
      assert.equal(record.user_id,user.user_id);
      assert.equal(JSON.parse(record.params)[3],updates[index]);
      assert.ok(Number.isFinite(Date.parse(record.executed_at)));
    }
    const failures = await api('/admin/query-logs?success=false&limit=100',admin);
    assert.ok(failures.some(log => log.sql_text.includes('password_hash') && log.error_message === '23505'
      && JSON.parse(log.params).every(v => v === '[REDACTED]')));
    const { rows } = await pool.query('SELECT params,error_message FROM query_log');
    for (const row of rows) {
      const value = JSON.stringify(row);
      assert.ok(!value.includes(password) && !value.includes(a.token) && !value.includes(b.token));
      assert.doesNotMatch(value,/\$2[aby]\$|eyJ[\w-]+\.[\w-]+\.[\w-]+/);
    }
  });

  test('demo CORS preflight and public rules exclude secrets',async () => {
    const { base } = context();
    const preflight = await fetch(base+'/wallet',{ method:'OPTIONS',headers:{
      Origin:'https://frontend.example', 'Access-Control-Request-Method':'GET',
      'Access-Control-Request-Headers':'Authorization,Content-Type'
    } });
    assert.equal(preflight.status,204);
    assert.equal(preflight.headers.get('access-control-allow-origin'),'*');
    assert.match(preflight.headers.get('access-control-allow-headers'),/authorization/i);
    const rules = await api('/rules');
    assert.equal(rules.REFERRAL_TRIGGER,process.env.REFERRAL_TRIGGER ?? 'on_verification');
    assert.ok(!Object.keys(rules).some(key => /SECRET|PASSWORD|JWT/.test(key)));
  });

  test('anonymous writes and private reads require login before object lookup',async () => {
    for (const path of ['/auth/me','/wallet','/requests','/notifications','/sessions','/sessions/1','/referrals','/disputes']) {
      await api(path,null,undefined,401);
    }
    for (const path of ['/users/me','/listings/1','/listings/1/status','/requests/1']) {
      await api(path,null,{},401,'PATCH');
    }
    for (const path of ['/listings','/listings/1/requests','/sessions','/sessions/1/participants',
      '/sessions/1/confirm','/sessions/1/cancel','/sessions/1/reviews','/disputes']) {
      await api(path,null,{},401);
    }
  });

  test('wallet pages reconcile during concurrent adjustments and across the connection pool',async () => {
    const { admin } = context();
    const owner = await member();
    const disputes = await Promise.all(Array.from({ length:12 },() =>
      api('/disputes',owner,{ description:'Concurrent wallet update' },201)));
    const results = await Promise.all(disputes.flatMap(d => [
      api('/admin/disputes/'+d.dispute_id+'/resolve',admin,{ ...reason,adjustment_amount:1 }),
      api('/wallet?limit=100',owner)
    ]));
    for (const snapshot of results.filter(r => r.transactions)) {
      assert.equal(snapshot.balance,snapshot.transactions.reduce((sum,t) => sum+t.amount,0));
    }
    assert.equal(await balance(owner),132);
  });

  test('later imported referrals cannot turn a subsequent lesson into a first completion',async () => {
    const { teacher,admin } = context();
    const learner = await member();
    const id = await listing();
    async function finish() {
      const s = await create(id,[learner]);
      const path = '/sessions/'+s.session_id+'/confirm';
      await api(path,teacher,{});
      await api(path,learner,{});
    }
    await finish();
    await pool.query(`INSERT INTO referral(inviter_user_id,invitee_user_id,referral_status,created_at)
      VALUES($1,$2,'pending',NOW())`,[admin.user_id,learner.user_id]);
    const prior = await balance(admin);
    await finish();
    assert.equal(await balance(learner),60);
    assert.equal(await balance(admin),prior);
  });

  test('participant additions close at the start even if no one has confirmed',async () => {
    const { teacher,a,b,c } = context();
    const id = await listing();
    const s = await create(id,[a,b]);
    const req = await request(id,c);
    await pool.query("UPDATE teaching_session SET scheduled_at=NOW()-interval '1 minute' WHERE session_id=$1",[s.session_id]);
    await api('/sessions/'+s.session_id+'/participants',teacher,{ request_id:req },409);
  });

  test('inbox is scoped to the owner, paginated and cleared by each final response',async () => {
    const { teacher,a,b,c,admin } = context();
    const owner = await member();
    const { listing_id:id } = await api('/listings',owner,defaults,201);
    const inbox = (who,params='') => api('/notifications'+params,who);
    const empty = { pending_incoming_requests_count:0, pending_request_count:0, requests:[] };
    assert.deepEqual(await inbox(owner),empty);
    await api('/listings/'+id+'/requests',owner,{},422);
    assert.deepEqual(await inbox(owner),empty);
    const ids = await Promise.all([a,b,c].map(user => request(id,user,false)));
    const all = await inbox(owner);
    assert.equal(all.pending_request_count,3);
    assert.equal(all.pending_incoming_requests_count,3);
    assert.deepEqual(all.requests.map(r => r.request_id),[...ids].sort((x,y) => y-x));
    for (const item of all.requests) {
      assert.deepEqual(Object.keys(item).sort(),['listing_id','request_id','requested_at','title']);
      assert.equal(item.listing_id,id);
      assert.equal(item.title,defaults.title);
      assert.ok(Number.isFinite(Date.parse(item.requested_at)));
    }
    const second = await inbox(owner,'?limit=1&offset=1');
    assert.equal(second.pending_request_count,3);
    assert.deepEqual(second.requests,[all.requests[1]]);
    assert.deepEqual(await inbox(owner,'?offset=3'),{ ...all,requests:[] });
    for (const viewer of [a,teacher,admin]) {
      const other = await inbox(viewer,'?user_id='+owner.user_id);
      assert.ok(!other.requests.some(r => ids.includes(r.request_id)));
    }
    await api('/notifications?limit=0',owner,undefined,400);
    await api('/requests/'+ids[0],b,{ status:'accepted' },403,'PATCH');
    assert.deepEqual(await inbox(owner),all);
    for (const [i,status] of ['accepted','rejected','withdrawn'].entries()) {
      await api('/requests/'+ids[i],i === 2 ? c : owner,{ status },200,'PATCH');
      const result = await inbox(owner);
      assert.equal(result.pending_request_count,2-i);
      assert.equal(result.pending_incoming_requests_count,2-i);
      assert.ok(!result.requests.some(r => r.request_id === ids[i]));
    }
    assert.deepEqual(await inbox(owner),empty);
  });

  test('admin history returns committed actions in order with targets and no private profile data',async () => {
    const { admin } = context();
    const id = await listing();
    const user = await member();
    const path = '/admin/users/'+user.user_id;
    const dispute = await api('/disputes',user,{ description:'Review' },201);
    await api('/admin/disputes/'+dispute.dispute_id+'/resolve',admin,reason);
    await api('/admin/listings/'+id+'/remove',admin,reason);
    await api(path+'/suspend',admin,reason);
    await api(path+'/suspend',admin,reason,409);
    await api(path+'/unsuspend',admin,reason);
    const actions = await api('/admin/actions?limit=4',admin);
    assert.deepEqual(actions.map(row => row.action_type),[
      'unsuspend_user','suspend_user','remove_listing','resolve_dispute'
    ]);
    assert.deepEqual(actions.map(row => row.target_user_id ?? row.target_listing_id ?? row.target_dispute_id),
      [user.user_id,user.user_id,id,dispute.dispute_id]);
    for (const row of actions) {
      assert.equal(row.admin_user_id,admin.user_id);
      assert.equal(row.reason,reason.reason);
      assert.ok(Number.isFinite(Date.parse(row.action_at)));
      assert.equal([row.target_user_id,row.target_listing_id,row.target_dispute_id].filter(Boolean).length,1);
      assert.equal(row.email,undefined);
    }
    assert.deepEqual(await api('/admin/actions?limit=2&offset=2',admin),actions.slice(2));
    await api('/admin/actions?limit=101',admin,undefined,400);
    await api('/admin/actions?offset=-1',admin,undefined,400);
  });
};

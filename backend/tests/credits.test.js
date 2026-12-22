const { test } = require('node:test');
const assert = require('node:assert/strict');
const { settle } = require('../src/services/credits');

const lesson = { type:'LESSON_PAYMENT', amount:60, from:1, to:2, session:3 };
const penalty = { type:'CANCELLATION_PENALTY', amount:15, from:1, to:2, cancellation:4 };
const reward = { type:'REFERRAL_BONUS', amount:30, to:2, referral:5 };
const welcome = { type:'WELCOME_BONUS', amount:120, to:2 };
const adjustment = { type:'ADMIN_ADJUSTMENT', amount:10, to:2 };

test('all credit context and source combinations are checked before the first SQL statement',async () => {
  // Try every subset of the three context columns, with and without a source.
  for (const example of [lesson,penalty,reward,welcome,adjustment]) {
    let accepted = 0;
    for (let mask = 0; mask < 16; mask++) {
      const payment = { type:example.type, amount:example.amount, to:example.to };
      ['session','cancellation','referral','from'].forEach((key,i) => {
        if (mask & (1 << i)) payment[key] = [3,4,5,1][i];
      });
      let calls = 0;
      const tx = { query:async () => {
        calls++;
        return { rows:[
          { credit_account_id:11,user_id:1,balance:120 },
          { credit_account_id:12,user_id:2,balance:120 }
        ].filter(a => a.user_id === payment.to || a.user_id === payment.from) };
      } };
      const valid = ['session','cancellation','referral','from'].every(key => payment[key] === example[key]);
      if (valid) {
        await settle(tx,[payment]);
        assert.ok(calls);
        accepted++;
      } else {
        await assert.rejects(settle(tx,[lesson,payment]),{ httpStatus:422 });
        assert.equal(calls,0);
      }
    }
    assert.equal(accepted,1);
  }
});

test('invalid amounts, identifiers, unknown types and self-transfers reject the entire batch',async () => {
  const tx = { query:async () => assert.fail('unexpected SQL') };
  for (const change of [
    { type:'UNKNOWN' },{ from:2 },{ from:0 },{ to:null },{ to:2147483648 },
    { session:-1 },{ session:'3' },{ amount:0 },{ amount:-1 },{ amount:1.5 },
  ]) {
    await assert.rejects(settle(tx,[welcome,{ ...lesson,...change }]),{ httpStatus:422 });
  }
});

test('zero configured rewards and penalties do not create ledger rows',async () => {
  const accounts = [
    { credit_account_id:11,user_id:1,balance:100 },
    { credit_account_id:12,user_id:2,balance:20 }
  ];
  const tx = { query:async sql => {
    assert.doesNotMatch(sql,/INSERT INTO credit_transaction/);
    return { rows:accounts };
  } };
  await settle(tx,[penalty,reward,welcome].map(p => ({ ...p,amount:0 })));
  assert.deepEqual(accounts.map(a => a.balance),[100,20]);
});

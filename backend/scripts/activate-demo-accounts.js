// Run explicitly against the disposable demo database with the backend's DB settings.
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');
const { db } = require('../src/config');

const accounts = [
  { label: 'Administrator', email: 'admin@campus-skillswap.test', role: 'admin' },
  { label: 'Instructor', email: 'ayse@campus-skillswap.test', role: 'member' },
  { label: 'Learner', email: 'selin@campus-skillswap.test', role: 'member' },
  { label: 'Eligible to review Session 4', email: 'zeynep@campus-skillswap.test', role: 'member' },
  { label: 'Empty lesson history', email: 'ekin@campus-skillswap.test', role: 'member' },
];

async function activate() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Activate demo accounts in a development environment.');
  }

  const credentials = await Promise.all(accounts.map(async (account) => {
    const password = randomBytes(18).toString('base64url');
    return { ...account, password, hash: await bcrypt.hash(password, 12) };
  }));

  const client = new Client(db);
  await client.connect();
  try {
    await client.query('BEGIN');
    for (const { email, role, hash } of credentials) {
      const { rowCount } = await client.query(`
        UPDATE user_account SET password_hash=$1
        WHERE email=$2 AND system_role=$3
          AND account_status='active' AND verification_status='verified'
      `, [hash, email, role]);
      if (rowCount !== 1) throw new Error(`Expected the seeded demo account ${email}.`);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }

  console.log(JSON.stringify(credentials.map(({ label, email, password }) => ({ label, email, password })), null, 2));
}

activate().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

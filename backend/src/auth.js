const jwt = require('jsonwebtoken');
const { jwtSecret } = require('./config');
const db = require('./db');
const { pilotStatus } = require('./services/pilot');
const { check, int, rows } = require('./http');

module.exports = async function auth(req,res,next) {
  // A stale client token must not prevent re-authentication.
  if (req.method === 'POST' && /^\/api\/auth\/(login|register)\/?$/i.test(req.path)) return next();
  const header = req.get('Authorization');
  if (!header) return next();
  let uid;
  try {
    const token = /^Bearer (\S+)$/i.exec(header)?.[1];
    uid = int(jwt.verify(token,jwtSecret,{ algorithms:['HS256'] }).sub);
  } catch {
    return res.status(401).json({ error:'Invalid or expired token' });
  }
  try {
    db.requestContext.getStore().userId = uid;
    const [user] = await rows(db,`SELECT user_id,full_name,email,bio,verification_status,account_status,system_role,created_at
      FROM user_account WHERE user_id=$1`,[uid]);
    check(user,401,'Unknown user');
    check(user.account_status === 'active',403,'Account inactive');
    user.pilot_eligible = await pilotStatus(db,user);
    req.user = user;
    next();
  } catch (err) { next(err); }
};

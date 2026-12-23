function check(condition, status = 400, message = 'Invalid input') {
  if (!condition) throw Object.assign(new Error(message), { httpStatus: status });
}
function int(v, min = 1, max = 2147483647) {
  if (typeof v === 'string' && /^\d+$/.test(v)) v = Number(v);
  check(Number.isInteger(v) && v >= min && v <= max);
  return v;
}
function str(v, max = 10000) {
  check(typeof v === 'string' && v.trim() && v.length <= max && !v.includes('\0'));
  return v.trim();
}
const optional = (v, max) => v == null || v === '' ? null : str(v, max);
function choice(v, allowed) {
  check(allowed.split(' ').includes(v), 400, 'Expected one of ' + allowed);
  return v;
}
const page = q => [int(q.limit ?? 25, 1, 100), int(q.offset ?? 0, 0)];
async function rows(db, sql, params, options) {
  return (await db.query(sql, params, options)).rows;
}
async function one(...args) {
  const [row] = await rows(...args);
  check(row, 404, 'Record not found');
  return row;
}
function route(access, fn, status = 200) {
  return async (req, res, next) => {
    try {
      const u = req.user;
      if (access !== 'public') {
        check(u, 401, 'Login required');
        if (access !== 'account') check(u.pilot_eligible,403,'Verified pilot membership required');
      }
      if (access === 'admin') check(u.system_role === 'admin', 403, 'Admin required');
      check(!Array.isArray(req.body),400,'Expected a JSON object');
      const id = req.params.id === undefined ? null : int(req.params.id);
      const result = await fn({ id, uid: u?.user_id, admin: u?.system_role === 'admin' && u.pilot_eligible,
        user: u, b: req.body || {}, q: req.query });
      res.status(status).json(result);
    } catch (err) { next(err); }
  };
}
// Map only known business errors. Keep database error details out of API responses.
const decisionErrors = new Map([
  ['CS001',[404,'Record not found']],
  ['CS002',[403,'Wrong role']],
  ['CS003',[409,'Already answered']],
  ['CS004',[409,'Listing inactive']],
]);
function errors(err, req, res, next) {
  const decision = decisionErrors.get(err.code);
  if (decision) return res.status(decision[0]).json({ error:decision[1] });
  if (err.code === '23514' && err.constraint === 'review_requires_attendance') {
    return res.status(403).json({ error:'Completed attendance required' });
  }
  const status = err.httpStatus || ({23505:409,23503:422,23514:422,'22003':422,'40P01':409})[err.code]
    || (err.status >= 400 && err.status < 500 ? err.status : 500);
  if (status === 500) console.error('Request failed', err.code || err.name);
  res.status(status).json({ error: err.httpStatus ? err.message :
    ({409:'Conflicting record',422:'Invalid reference or value',500:'Unexpected server error'})[status] || 'Invalid request' });
}
module.exports = { check, int, str, optional, choice, page, rows, one, route, errors };

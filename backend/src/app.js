const express = require('express');
const db = require('./db');
const { query, requestContext } = db;
const { corsOrigin } = require('./config');
const { institutionIds } = require('./services/pilot');
const { route, rows, errors } = require('./http');
const app = express();
app.use(require('cors')({ origin: corsOrigin && corsOrigin !== '*' ? [corsOrigin] : corsOrigin }));
app.use(express.json());
app.use((req,res,next) => requestContext.run({ userId:null },next));
app.use(require('./auth'));
// GET /api/health - is the API up and can it reach the database?
app.get('/api/health', async (req, res) => {
  try {
    await query('SELECT 1');
    if (requestContext.getStore().auditFailed) {
      return res.status(503).json({ status:'error', database:'connected', audit_log:'unavailable', query_log:'unavailable' });
    }
    res.json({ status: 'ok', database: 'connected', audit_log: 'ok' });
  } catch (err) {
    res.status(503).json({ status: 'error', database: 'unavailable',
      audit_log: requestContext.getStore().auditFailed ? 'unavailable' : 'ok' });
  }
});

// GET /api/categories - skill categories with their parent category
app.get('/api/categories', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT c.category_id, c.name, c.description, c.parent_category_id, p.name AS parent_name
       FROM skill_category c
       LEFT JOIN skill_category p ON p.category_id = c.parent_category_id
       ORDER BY COALESCE(p.name, c.name), c.parent_category_id NULLS FIRST, c.name`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});
app.get('/api/rules',(req,res) => res.json(require('./config/rules')));
app.get('/api/institutions',route('public',() => rows(db,
  'SELECT i.*, institution_id=ANY($1::int[]) AS pilot_eligible FROM institution i ORDER BY name',[institutionIds])));
app.use('/api',require('./routes/users'),require('./routes/listings').router,
  require('./routes/sessions'),require('./routes/wallet'));
app.use((req,res) => res.status(404).json({ error:'Route not found' }));
app.use(errors);
module.exports = app;

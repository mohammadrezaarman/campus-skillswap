const express = require('express');
const config = require('./config');
const { query, requestContext } = require('./db');

const app = express();
app.use(express.json());

// Every request gets its own context, so the query logger can record which user ran each SQL
// (filled in once login is added).
app.use((req, res, next) => requestContext.run({ userId: null }, next));

// GET /api/health - is the API up and can it reach the database?
app.get('/api/health', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(503).json({ status: 'error', database: err.message });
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

// Next routes: auth, listings, requests, sessions, wallet, admin

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Unexpected server error' });
});

app.listen(config.port, () => {
  console.log(`Campus SkillSwap API listening on port ${config.port}`);
});

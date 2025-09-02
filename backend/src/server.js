import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.BACKEND_PORT || 4000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', '..', 'db', 'tasktrack.sqlite');

const db = new Database(DB_FILE);
const app = express();
app.use(cors());
app.use(express.json());

const PRIORITIES = new Set(['low', 'med', 'high']);
const STATUSES = new Set(['todo', 'doing', 'done']);

// Helpers
const likeWrap = (s) => `%${s.replace(/%/g, '')}%`;

// --- USERS (helper endpoint for UI) ---
app.get('/users', (req, res) => {
  const users = db.prepare('SELECT id, name FROM users ORDER BY id').all();
  res.json(users);
});

// --- TASKS ---
app.post('/tasks', (req, res) => {
  try {
    const { title, description = '', assignee_id, priority = 'med', status = 'todo', due_date } = req.body;
    if (!title || !assignee_id || !due_date) {
      return res.status(400).json({ error: 'title, assignee_id, and due_date are required' });
    }
    if (!PRIORITIES.has(priority) || !STATUSES.has(status)) {
      return res.status(400).json({ error: 'invalid priority or status' });
    }

    const nowIso = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO tasks (title, description, assignee_id, priority, status, due_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(title, description, assignee_id, priority, status, due_date, nowIso);
    const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(row);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

app.get('/tasks', (req, res) => {
  try {
    const { status, assignee, q, page = 1, page_size = 20 } = req.query;

    let where = [];
    let params = [];

    if (status && STATUSES.has(status)) {
      where.push('t.status = ?');
      params.push(status);
    }
    if (assignee) {
      where.push('t.assignee_id = ?');
      params.push(Number(assignee));
    }
    if (q) {
      where.push('(t.title LIKE ? OR t.description LIKE ?)');
      params.push(likeWrap(q), likeWrap(q));
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const count = db.prepare(`SELECT COUNT(*) as c FROM tasks t ${whereSql}`).get(...params).c;

    const limit = Math.max(1, Math.min(100, Number(page_size)));
    const offset = (Math.max(1, Number(page)) - 1) * limit;

    const rows = db.prepare(
      `SELECT t.*, u.name as assignee
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       ${whereSql}
       ORDER BY
         CASE t.priority WHEN 'high' THEN 1 WHEN 'med' THEN 2 ELSE 3 END ASC,
         t.due_date ASC
       LIMIT ? OFFSET ?`
    ).all(...params, limit, offset);

    res.json({ total: count, page: Number(page), page_size: limit, items: rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

app.patch('/tasks/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const { title, description, status, priority, assignee_id, due_date } = req.body;
    const sets = [];
    const params = [];

    if (title !== undefined) { sets.push('title = ?'); params.push(title); }
    if (description !== undefined) { sets.push('description = ?'); params.push(description); }
    if (status !== undefined) {
      if (!STATUSES.has(status)) return res.status(400).json({ error: 'invalid status' });
      sets.push('status = ?'); params.push(status);
    }
    if (priority !== undefined) {
      if (!PRIORITIES.has(priority)) return res.status(400).json({ error: 'invalid priority' });
      sets.push('priority = ?'); params.push(priority);
    }
    if (assignee_id !== undefined) { sets.push('assignee_id = ?'); params.push(Number(assignee_id)); }
    if (due_date !== undefined) { sets.push('due_date = ?'); params.push(due_date); }

    if (!sets.length) return res.status(400).json({ error: 'no fields to update' });

    const info = db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run(...params, id);
    if (info.changes === 0) return res.status(404).json({ error: 'not found' });

    const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    res.json(row);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

// --- TIME ENTRIES ---
app.post('/time-entries', (req, res) => {
  try {
    const { task_id, user_id, start_ts, end_ts } = req.body;
    if (!task_id || !user_id || !start_ts || !end_ts) {
      return res.status(400).json({ error: 'task_id, user_id, start_ts, end_ts required' });
    }
    if (new Date(end_ts) <= new Date(start_ts)) {
      return res.status(400).json({ error: 'end_ts must be greater than start_ts' });
    }
    const stmt = db.prepare('INSERT INTO time_entries (task_id, user_id, start_ts, end_ts) VALUES (?, ?, ?, ?)');
    const info = stmt.run(Number(task_id), Number(user_id), start_ts, end_ts);
    const row = db.prepare('SELECT * FROM time_entries WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(row);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

// --- REPORTS ---
app.get('/reports/daily', (req, res) => {
  try {
    const { date } = req.query; // YYYY-MM-DD
    if (!date) return res.status(400).json({ error: 'date (YYYY-MM-DD) is required' });

    const dayStart = `${date}T00:00:00`;
    const dayEnd = `${date}T23:59:59`;

    const totals = db.prepare(
      `SELECT u.name as user, ROUND(SUM((julianday(end_ts) - julianday(start_ts)) * 24 * 60)) as minutes
       FROM time_entries te
       JOIN users u ON u.id = te.user_id
       WHERE te.start_ts >= ? AND te.end_ts <= ?
       GROUP BY u.id
       ORDER BY u.name`
    ).all(dayStart, dayEnd);

    const overdue = db.prepare(
      `SELECT t.id, t.title, u.name as assignee, t.due_date
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE date(t.due_date) < date(?) AND t.status <> 'done'
       ORDER BY t.due_date ASC`
    ).all(date);

    res.json({ totals_by_user: totals, overdue_tasks: overdue });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server error' });
  }
});

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});
-- Create tables
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  assignee_id INTEGER NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('low','med','high')),
  status TEXT NOT NULL CHECK (status IN ('todo','doing','done')),
  due_date TEXT NOT NULL,              -- YYYY-MM-DD
  created_at TEXT NOT NULL,            -- ISO timestamp
  FOREIGN KEY (assignee_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS time_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  start_ts TEXT NOT NULL,              -- ISO timestamp
  end_ts TEXT NOT NULL,                -- ISO timestamp
  FOREIGN KEY (task_id) REFERENCES tasks(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Seed users
INSERT INTO users (name) VALUES ('Alice');
INSERT INTO users (name) VALUES ('Bob');
INSERT INTO users (name) VALUES ('Carol');

-- Helper times using SQLite date/time functions (relative to now)
-- Two overdue tasks: due 2 and 1 days ago

-- Seed tasks (10+)
INSERT INTO tasks (title, description, assignee_id, priority, status, due_date, created_at) VALUES
('Fix API', 'Resolve 500 on /orders endpoint', 2, 'high', 'doing', date('now','-2 day'), datetime('now')),
('Build UI', 'Implement task list and filters', 1, 'med', 'todo', date('now','+1 day'), datetime('now')),
('Write tests', 'Add unit tests for services', 3, 'low', 'todo', date('now','+3 day'), datetime('now')),
('Design DB', 'Finalize schema for tasks/time entries', 1, 'high', 'done', date('now','-1 day'), datetime('now')),
('Docs Pass', 'Write basic API docs', 2, 'med', 'doing', date('now'), datetime('now')),
('Seed Data', 'Add sample tasks/time', 3, 'low', 'done', date('now','-1 day'), datetime('now')),
('Refactor UI', 'Clean components', 1, 'med', 'todo', date('now','+5 day'), datetime('now')),
('Overdue Bug', 'Hotfix null pointer', 2, 'high', 'todo', date('now','-1 day'), datetime('now')),
('QA Sweep', 'Manual smoke testing', 3, 'low', 'doing', date('now','+2 day'), datetime('now')),
('Polish Styles', 'Improve spacing/typography', 1, 'low', 'todo', date('now','+7 day'), datetime('now'));

-- Seed time entries for "today" so daily report shows totals
-- Alice: 90 minutes on tasks 2 & 3
INSERT INTO time_entries (task_id, user_id, start_ts, end_ts) VALUES
(2, 1, datetime('now','start of day','+09 hours'), datetime('now','start of day','+10 hours')),  -- 60m
(3, 1, datetime('now','start of day','+11 hours'), datetime('now','start of day','+11 hours','+30 minutes')); -- 30m

-- Bob: 60 minutes on task 1
INSERT INTO time_entries (task_id, user_id, start_ts, end_ts) VALUES
(1, 2, datetime('now','start of day','+12 hours'), datetime('now','start of day','+13 hours'));
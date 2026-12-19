-- TaskBoard Kanban Task Management System
-- Seed Data for Development & Testing
-- Sample Credentials (Password for all sample accounts: Password123!):
--   1. Alice Johnson (Owner):  alice@taskboard.dev  / Password123!
--   2. Bob Smith (Member):     bob@taskboard.dev    / Password123!
--   3. Charlie Davis (Guest):  charlie@taskboard.dev / Password123!

PRAGMA foreign_keys = ON;

-- Users (bcrypt hash of "Password123!" with 10 salt rounds)
-- Synthetic .dev sample accounts are explicitly seeded as verified for evaluation.
INSERT INTO users (id, name, email, password_hash, email_verified, verified_at) VALUES
  (1, 'Alice Johnson', 'alice@taskboard.dev', '$2b$10$74a2HBGKxvHH4AHtsxrG3eYsYG7.s7K.A3dm6g6lz4bkP966PTQIO', 1, CURRENT_TIMESTAMP),
  (2, 'Bob Smith', 'bob@taskboard.dev', '$2b$10$74a2HBGKxvHH4AHtsxrG3eYsYG7.s7K.A3dm6g6lz4bkP966PTQIO', 1, CURRENT_TIMESTAMP),
  (3, 'Charlie Davis', 'charlie@taskboard.dev', '$2b$10$74a2HBGKxvHH4AHtsxrG3eYsYG7.s7K.A3dm6g6lz4bkP966PTQIO', 1, CURRENT_TIMESTAMP);

-- Sample Board
INSERT INTO boards (id, name, description, owner_id) VALUES
  (1, 'Website Redesign & Launch', 'Q2 marketing website refresh, API integration, and QA launch checklist.', 1);

-- Board Membership (Alice = owner, Bob = member; Charlie is intentionally not a member for testing invitations & 403s)
INSERT INTO board_members (board_id, user_id, role) VALUES
  (1, 1, 'owner'),
  (1, 2, 'member');

-- Default Columns (0-indexed positions)
INSERT INTO columns (id, board_id, name, position) VALUES
  (1, 1, 'To Do', 0),
  (2, 1, 'In Progress', 1),
  (3, 1, 'Done', 2);

-- Sample Tasks (9 tasks across columns, priorities, due dates, and assignees)
INSERT INTO tasks (id, board_id, column_id, title, description, priority, due_date, assignee_id, created_by, position) VALUES
  (1, 1, 1, 'Audit existing landing page copy', 'Review current messaging, headings, and call-to-action sections for clarity and conversion.', 'Medium', date('now', '+5 days'), 1, 1, 0),
  (2, 1, 1, 'Fix mobile navigation overlap bug', 'Hamburger menu overlaps hero text on viewports narrower than 375px.', 'High', date('now', '-2 days'), 2, 1, 1),
  (3, 1, 1, 'Design pricing comparison table', 'Create responsive three-tier pricing layout with clear feature checkmarks.', 'Low', date('now', '+9 days'), NULL, 1, 2),
  (4, 1, 1, 'Set up automated smoke tests', 'Add end-to-end health checks for login, board loading, and task creation.', 'Medium', date('now', '+3 days'), 2, 2, 3),

  (5, 1, 2, 'Implement responsive hero section', 'Build updated hero banner with optimized SVG illustration and accessible CTA buttons.', 'High', date('now', '-1 day'), 1, 1, 0),
  (6, 1, 2, 'Integrate contact form validation', 'Ensure inline error messages and server-side sanitization for lead submissions.', 'High', date('now', '+2 days'), 2, 1, 1),
  (7, 1, 2, 'Optimize image assets and lazy loading', 'Compress PNG/WebP assets and configure native lazy loading below the fold.', 'Low', NULL, 1, 2, 2),

  (8, 1, 3, 'Finalize color palette and typography tokens', 'Establish CSS custom properties for primary, neutral, and semantic status colors.', 'Medium', date('now', '-4 days'), 1, 1, 0),
  (9, 1, 3, 'Configure SQLite schema and foreign keys', 'Create normalized tables with cascading deletes and indexing.', 'High', date('now', '-3 days'), 2, 1, 1);

-- Sample Comments
INSERT INTO comments (task_id, user_id, content) VALUES
  (2, 1, 'Reproduced this on iPhone SE viewport in DevTools. Let us prioritize before Friday.'),
  (2, 2, 'Investigating the z-index and flex-wrap rules on the header container now.'),
  (5, 2, 'Hero CTA alignment looks great on desktop; checking tablet breakpoint next.');

-- Sample Activity Log
INSERT INTO activity_log (task_id, user_id, action) VALUES
  (1, 1, 'Created task in "To Do"'),
  (2, 1, 'Created task in "To Do" and assigned to Bob Smith'),
  (5, 1, 'Moved task from "To Do" to "In Progress"'),
  (8, 1, 'Moved task from "In Progress" to "Done"'),
  (9, 1, 'Moved task from "In Progress" to "Done"');

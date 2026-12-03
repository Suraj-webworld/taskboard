const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const fs = require('node:fs');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_for_taskboard_suite';

const { initDatabase, setDb, closeDb, getDb } = require('../server/db');
const app = require('../server/app');

async function registerUser(name, email, password = 'Password123!') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password });
  return res;
}

describe('TaskBoard REST API Integration Tests', () => {
  beforeEach(() => {
    const db = initDatabase(':memory:');
    setDb(db);
  });

  afterEach(() => {
    closeDb();
  });

  describe('Authentication Module', () => {
    it('registers a user, hashes password, and rejects duplicate emails', async () => {
      const res = await registerUser('Alice Test', 'Alice@Example.com');
      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.ok(res.body.data.token);
      assert.equal(res.body.data.user.email, 'alice@example.com');
      assert.equal(res.body.data.user.password_hash, undefined);

      // Verify bcrypt hash stored in SQLite
      const row = getDb().prepare('SELECT password_hash FROM users WHERE id = ?').get(res.body.data.user.id);
      assert.ok(row.password_hash.startsWith('$2'));

      // Duplicate email (case-insensitive)
      const dup = await registerUser('Alice Clone', 'alice@example.com');
      assert.equal(dup.status, 400);
      assert.equal(dup.body.success, false);
    });

    it('logs in with valid credentials and rejects invalid credentials or missing JWT', async () => {
      await registerUser('Alice Test', 'alice@example.com', 'Secret123!');

      const loginOk = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@example.com', password: 'Secret123!' });
      assert.equal(loginOk.status, 200);
      assert.ok(loginOk.body.data.token);

      const badPass = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@example.com', password: 'WrongPassword' });
      assert.equal(badPass.status, 401);

      const noAuth = await request(app).get('/api/boards');
      assert.equal(noAuth.status, 401);
    });
  });

  describe('Boards, Members & Authorization', () => {
    it('creates a board with 3 default columns and enforces owner vs member vs non-member access', async () => {
      const alice = (await registerUser('Alice', 'alice@test.com')).body.data;
      const bob = (await registerUser('Bob', 'bob@test.com')).body.data;
      const charlie = (await registerUser('Charlie', 'charlie@test.com')).body.data;

      // Alice creates board
      const createRes = await request(app)
        .post('/api/boards')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Sprint Board', description: 'MVP delivery' });

      assert.equal(createRes.status, 201);
      const boardId = createRes.body.data.board.id;
      assert.deepEqual(
        createRes.body.data.columns.map((c) => c.name),
        ['To Do', 'In Progress', 'Done']
      );

      // Non-member Bob cannot access board
      const bobDeny = await request(app)
        .get(`/api/boards/${boardId}`)
        .set('Authorization', `Bearer ${bob.token}`);
      assert.equal(bobDeny.status, 403);

      // Owner invites Bob
      const inviteRes = await request(app)
        .post(`/api/boards/${boardId}/members`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ email: 'bob@test.com' });
      assert.equal(inviteRes.status, 201);

      // Bob can now view board and list it
      const bobList = await request(app)
        .get('/api/boards')
        .set('Authorization', `Bearer ${bob.token}`);
      assert.equal(bobList.status, 200);
      assert.equal(bobList.body.data.boards.length, 1);

      // Bob (member) cannot rename or delete board or invite Charlie
      const bobRename = await request(app)
        .put(`/api/boards/${boardId}`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ name: 'Hacked Name' });
      assert.equal(bobRename.status, 403);

      const bobInvite = await request(app)
        .post(`/api/boards/${boardId}/members`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ email: 'charlie@test.com' });
      assert.equal(bobInvite.status, 403);

      const bobDelete = await request(app)
        .delete(`/api/boards/${boardId}`)
        .set('Authorization', `Bearer ${bob.token}`);
      assert.equal(bobDelete.status, 403);

      // Owner can rename and delete board (cascading columns)
      const ownerRename = await request(app)
        .put(`/api/boards/${boardId}`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Renamed Sprint Board', description: 'Updated desc' });
      assert.equal(ownerRename.status, 200);
      assert.equal(ownerRename.body.data.board.name, 'Renamed Sprint Board');

      const ownerDelete = await request(app)
        .delete(`/api/boards/${boardId}`)
        .set('Authorization', `Bearer ${alice.token}`);
      assert.equal(ownerDelete.status, 200);

      const remainingCols = getDb()
        .prepare('SELECT COUNT(*) AS c FROM columns WHERE board_id = ?')
        .get(boardId).c;
      assert.equal(remainingCols, 0);
    });
  });

  describe('Columns, Tasks, Search & Comments', () => {
    it('manages columns safely, validates assignees, filters tasks, and enforces comment author deletion', async () => {
      const alice = (await registerUser('Alice', 'alice@test.com')).body.data;
      const bob = (await registerUser('Bob', 'bob@test.com')).body.data;
      const outsider = (await registerUser('Eve', 'eve@test.com')).body.data;

      const boardData = (
        await request(app)
          .post('/api/boards')
          .set('Authorization', `Bearer ${alice.token}`)
          .send({ name: 'Team Board' })
      ).body.data;
      const boardId = boardData.board.id;
      const [todoCol, inProgCol] = boardData.columns;

      await request(app)
        .post(`/api/boards/${boardId}/members`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ email: 'bob@test.com' });

      // Add & reorder column
      const newColRes = await request(app)
        .post(`/api/boards/${boardId}/columns`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ name: 'Review' });
      assert.equal(newColRes.status, 201);
      const reviewCol = newColRes.body.data.column;

      const reorderColRes = await request(app)
        .put(`/api/columns/${reviewCol.id}`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ name: 'Code Review', position: 2 });
      assert.equal(reorderColRes.status, 200);
      assert.deepEqual(
        reorderColRes.body.data.columns.map((c) => c.name),
        ['To Do', 'In Progress', 'Code Review', 'Done']
      );

      // Create tasks
      const task1 = (
        await request(app)
          .post(`/api/columns/${todoCol.id}/tasks`)
          .set('Authorization', `Bearer ${alice.token}`)
          .send({
            title: 'Build auth API',
            description: 'JWT and bcrypt',
            priority: 'High',
            dueDate: '2025-01-10',
            assigneeId: bob.user.id
          })
      ).body.data.task;

      await request(app)
        .post(`/api/columns/${inProgCol.id}/tasks`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({
          title: 'Write CSS grid',
          description: 'Responsive Kanban layout',
          priority: 'Low',
          assigneeId: alice.user.id
        });

      // Reject assigning task to non-member
      const badAssign = await request(app)
        .put(`/api/tasks/${task1.id}`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ assigneeId: outsider.user.id });
      assert.equal(badAssign.status, 400);

      // Prevent deleting non-empty column
      const deleteNonEmpty = await request(app)
        .delete(`/api/columns/${todoCol.id}`)
        .set('Authorization', `Bearer ${alice.token}`);
      assert.equal(deleteNonEmpty.status, 400);

      // Member cannot delete empty column; owner can
      const bobDelCol = await request(app)
        .delete(`/api/columns/${reviewCol.id}`)
        .set('Authorization', `Bearer ${bob.token}`);
      assert.equal(bobDelCol.status, 403);

      const ownerDelCol = await request(app)
        .delete(`/api/columns/${reviewCol.id}`)
        .set('Authorization', `Bearer ${alice.token}`);
      assert.equal(ownerDelCol.status, 200);

      // Combined search & filters
      const searchRes = await request(app)
        .get(`/api/boards/${boardId}/tasks?q=JWT&priority=High&assignee=${bob.user.id}`)
        .set('Authorization', `Bearer ${alice.token}`);
      assert.equal(searchRes.status, 200);
      assert.equal(searchRes.body.data.tasks.length, 1);
      assert.equal(searchRes.body.data.tasks[0].id, task1.id);

      const myTasksRes = await request(app)
        .get(`/api/boards/${boardId}/tasks?assignee=me`)
        .set('Authorization', `Bearer ${bob.token}`);
      assert.equal(myTasksRes.status, 200);
      assert.equal(myTasksRes.body.data.tasks.length, 1);

      // Comments & author-only deletion
      const cmtRes = await request(app)
        .post(`/api/tasks/${task1.id}/comments`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ content: 'Started working on middleware.' });
      assert.equal(cmtRes.status, 201);
      const commentId = cmtRes.body.data.comment.id;

      // Alice cannot delete Bob's comment
      const aliceDelCmt = await request(app)
        .delete(`/api/comments/${commentId}`)
        .set('Authorization', `Bearer ${alice.token}`);
      assert.equal(aliceDelCmt.status, 403);

      // Bob can delete his own comment
      const bobDelCmt = await request(app)
        .delete(`/api/comments/${commentId}`)
        .set('Authorization', `Bearer ${bob.token}`);
      assert.equal(bobDelCmt.status, 200);

      // Removing Bob unassigns his tasks
      const remRes = await request(app)
        .delete(`/api/boards/${boardId}/members/${bob.user.id}`)
        .set('Authorization', `Bearer ${alice.token}`);
      assert.equal(remRes.status, 200);

      const refreshedTask = await request(app)
        .get(`/api/tasks/${task1.id}`)
        .set('Authorization', `Bearer ${alice.token}`);
      assert.equal(refreshedTask.body.data.task.assignee_id, null);
    });

    it('verifies seed.sql loads cleanly and sample credentials authenticate', async () => {
      const db = getDb();
      const seedSql = fs.readFileSync(path.resolve(__dirname, '../database/seed.sql'), 'utf8');
      db.exec(seedSql);

      const login = await request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@taskboard.dev', password: 'Password123!' });
      assert.equal(login.status, 200);

      const boardRes = await request(app)
        .get('/api/boards/1')
        .set('Authorization', `Bearer ${login.body.data.token}`);
      assert.equal(boardRes.status, 200);
      assert.equal(boardRes.body.data.columns.length, 3);
      assert.ok(boardRes.body.data.tasks.length >= 8);
    });

    it('loads a board with 100 tasks well under 2 seconds', async () => {
      const alice = (await registerUser('Perf User', 'perf@test.com')).body.data;
      const boardData = (
        await request(app)
          .post('/api/boards')
          .set('Authorization', `Bearer ${alice.token}`)
          .send({ name: 'Performance Board' })
      ).body.data;
      const colId = boardData.columns[0].id;

      const db = getDb();
      const insertStmt = db.prepare(
        'INSERT INTO tasks (board_id, column_id, title, description, priority, created_by, position) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      db.transaction(() => {
        for (let i = 0; i < 100; i++) {
          insertStmt.run(boardData.board.id, colId, `Task ${i}`, 'Load test task', 'Medium', alice.user.id, i);
        }
      })();

      const start = performance.now();
      const res = await request(app)
        .get(`/api/boards/${boardData.board.id}`)
        .set('Authorization', `Bearer ${alice.token}`);
      const elapsedMs = performance.now() - start;

      assert.equal(res.status, 200);
      assert.equal(res.body.data.tasks.length, 100);
      assert.ok(elapsedMs < 2000, `Expected < 2000ms, got ${elapsedMs.toFixed(1)}ms`);
    });
  });
});

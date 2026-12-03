const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_for_ordering_suite';

const { initDatabase, setDb, closeDb, getDb } = require('../server/db');
const app = require('../server/app');

describe('Task Ordering & Transaction Integrity Tests', () => {
  let token;
  let boardId;
  let colA;
  let colB;

  beforeEach(async () => {
    const db = initDatabase(':memory:');
    setDb(db);

    const reg = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Order Tester', email: 'order@test.com', password: 'Password123!' });
    token = reg.body.data.token;

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Ordering Board' });

    boardId = boardRes.body.data.board.id;
    colA = boardRes.body.data.columns[0];
    colB = boardRes.body.data.columns[1];
  });

  afterEach(() => {
    closeDb();
  });

  async function createTask(colId, title) {
    const res = await request(app)
      .post(`/api/columns/${colId}/tasks`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title });
    assert.equal(res.status, 201);
    return res.body.data.task;
  }

  function getColumnOrder(colId) {
    return getDb()
      .prepare('SELECT title, position FROM tasks WHERE column_id = ? ORDER BY position ASC, id ASC')
      .all(colId);
  }

  it('reorders tasks cleanly within the same column (move down and move up)', async () => {
    const t0 = await createTask(colA.id, 'T0');
    const t1 = await createTask(colA.id, 'T1');
    const t2 = await createTask(colA.id, 'T2');
    const t3 = await createTask(colA.id, 'T3');

    // Move T0 from index 0 to index 2 -> [T1, T2, T0, T3]
    const moveDown = await request(app)
      .patch(`/api/tasks/${t0.id}/move`)
      .set('Authorization', `Bearer ${token}`)
      .send({ columnId: colA.id, position: 2 });
    assert.equal(moveDown.status, 200);
    assert.deepEqual(
      getColumnOrder(colA.id),
      [
        { title: 'T1', position: 0 },
        { title: 'T2', position: 1 },
        { title: 'T0', position: 2 },
        { title: 'T3', position: 3 }
      ]
    );

    // Move T3 from index 3 to index 0 -> [T3, T1, T2, T0]
    const moveUp = await request(app)
      .patch(`/api/tasks/${t3.id}/move`)
      .set('Authorization', `Bearer ${token}`)
      .send({ columnId: colA.id, position: 0 });
    assert.equal(moveUp.status, 200);
    assert.deepEqual(
      getColumnOrder(colA.id),
      [
        { title: 'T3', position: 0 },
        { title: 'T1', position: 1 },
        { title: 'T2', position: 2 },
        { title: 'T0', position: 3 }
      ]
    );
  });

  it('moves tasks across columns and renumbers both source and target contiguously', async () => {
    const a0 = await createTask(colA.id, 'A0');
    const a1 = await createTask(colA.id, 'A1');
    const a2 = await createTask(colA.id, 'A2');

    const b0 = await createTask(colB.id, 'B0');
    const b1 = await createTask(colB.id, 'B1');

    // Move A1 into colB at index 1 -> colA: [A0(0), A2(1)], colB: [B0(0), A1(1), B1(2)]
    const moveCross = await request(app)
      .patch(`/api/tasks/${a1.id}/move`)
      .set('Authorization', `Bearer ${token}`)
      .send({ columnId: colB.id, position: 1 });
    assert.equal(moveCross.status, 200);

    assert.deepEqual(getColumnOrder(colA.id), [
      { title: 'A0', position: 0 },
      { title: 'A2', position: 1 }
    ]);
    assert.deepEqual(getColumnOrder(colB.id), [
      { title: 'B0', position: 0 },
      { title: 'A1', position: 1 },
      { title: 'B1', position: 2 }
    ]);

    // Deleting A1 renumbers colB -> [B0(0), B1(1)]
    const delRes = await request(app)
      .delete(`/api/tasks/${a1.id}`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(delRes.status, 200);
    assert.deepEqual(getColumnOrder(colB.id), [
      { title: 'B0', position: 0 },
      { title: 'B1', position: 1 }
    ]);
  });

  it('rejects moving a task to a column belonging to another board', async () => {
    const otherBoard = (
      await request(app)
        .post('/api/boards')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Other Board' })
    ).body.data;
    const otherCol = otherBoard.columns[0];
    const t = await createTask(colA.id, 'Board A Task');

    const res = await request(app)
      .patch(`/api/tasks/${t.id}/move`)
      .set('Authorization', `Bearer ${token}`)
      .send({ columnId: otherCol.id, position: 0 });
    assert.equal(res.status, 400);
  });
});

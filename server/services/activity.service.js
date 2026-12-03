/**
 * Record an entry in the task activity log.
 * Should be called inside an existing DB connection / transaction.
 */
function logActivity(db, taskId, userId, action) {
  db.prepare('INSERT INTO activity_log (task_id, user_id, action) VALUES (?, ?, ?)').run(
    taskId,
    userId,
    action
  );
}

module.exports = { logActivity };

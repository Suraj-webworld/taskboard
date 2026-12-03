# TaskBoard — Task & Column Ordering Logic

## Chosen Approach: Contiguous Integer Positions (`0..n-1`) Inside SQLite Transactions

TaskBoard uses **0-indexed contiguous integer positions** (`0, 1, 2, ..., n - 1`) for both **columns within a board** and **tasks within a column**, updated atomically inside `better-sqlite3` SQLite transactions.

### Why Integer Renumbering Over Gap-Based Ordering?

1. **Zero Drift / No Rebalancing Edge Cases**: Gap-based floating-point or integer spacing (e.g., `1000, 2000, 3000`) eventually suffers from precision exhaustion after repeated insertions between two adjacent items, requiring periodic rebalancing. Contiguous integers `0..n-1` never exhaust precision.
2. **Simplicity & Predictability**: Column sizes in a Kanban MVP are small (typically 5–100 tasks). Updating `0..n-1` inside a single SQLite `BEGIN ... COMMIT` transaction executes in under 1 millisecond with `better-sqlite3`.
3. **Invariant Guarantee**: After every create, move, reorder, or delete operation, the positions in the affected column(s) are strictly contiguous `0, 1, ..., count - 1` with no duplicates and no gaps.

---

## Algorithm: Moving a Task (`PATCH /api/tasks/:id/move`)

Input: `taskId`, `targetColumnId`, `targetPosition` (0-indexed integer).

Inside a single atomic SQLite transaction (`db.transaction(...)`):

1. **Validate**:
   - Load the task `T` (`id`, `board_id`, `column_id`, `position`).
   - Load `targetColumn` and verify `targetColumn.board_id === T.board_id` (prevents cross-board moves).
2. **Same-Column Reorder** (`sourceColumnId === targetColumnId`):
   - Query all tasks in `sourceColumnId` excluding `T`, ordered by `position ASC, id ASC`.
   - Clamp `targetPosition` into `[0, remainingTasks.length]`.
   - Insert `T` into `remainingTasks` at index `targetPosition`.
   - Update `position = index` (`0..n-1`) for every task in the array and refresh `updated_at` on `T`.
3. **Cross-Column Move** (`sourceColumnId !== targetColumnId`):
   - **Source column**: Query all tasks in `sourceColumnId` excluding `T`, ordered by `position ASC, id ASC`. Reassign `position = index` (`0..m-1`).
   - **Target column**: Query all tasks in `targetColumnId` excluding `T`, ordered by `position ASC, id ASC`. Clamp `targetPosition` into `[0, targetTasks.length]`. Insert `T` into `targetTasks` at `targetPosition`.
   - Update `T`'s `column_id = targetColumnId` and `updated_at = CURRENT_TIMESTAMP`, and assign `position = index` (`0..k-1`) to every task in `targetTasks`.
4. **Audit**:
   - If the column changed, append an entry to `activity_log` (`"Moved task from \"<Source>\" to \"<Target>\""`).

---

## Algorithm: Creating & Deleting Tasks

- **Create (`POST /api/columns/:id/tasks`)**: Inside a transaction, query `COALESCE(MAX(position), -1) + 1` in the target column and insert at that index (appends cleanly to the bottom of the column).
- **Delete (`DELETE /api/tasks/:id`)**: Inside a transaction, delete the task and renumber remaining tasks in its column to `0..n-1`.

---

## Algorithm: Column Reordering & Safe Deletion

- **Reorder (`PUT /api/columns/:id`)**: Inside a transaction, fetch all columns of the board excluding `C` ordered by `position ASC, id ASC`, clamp `newPosition` to `[0, remaining.length]`, splice `C` at `newPosition`, and assign `0..n-1`.
- **Safe Deletion Policy (`DELETE /api/columns/:id`)**:
  - Restricted to the **board owner**.
  - Checks `SELECT COUNT(*) AS count FROM tasks WHERE column_id = ?`.
  - If `count > 0`, deletion is **blocked** with `400 Bad Request` (`"Cannot delete column while it contains tasks. Please move or delete all tasks in this column first."`).
  - If `count === 0`, deletes the column and renumbers the remaining columns `0..n-1` inside a transaction.

/**
 * Kanban Board Page Controller:
 * Maintains centralized client state, renders board/columns/tasks,
 * coordinates filters, members modal, board settings, and drag-and-drop moves.
 */
(function () {
  if (!api.requireAuthOrRedirect()) return;

  const params = new URLSearchParams(window.location.search);
  const boardId = Number(params.get('id'));

  const state = {
    user: api.getStoredUser(),
    board: null,
    members: [],
    columns: [],
    allTasks: [],
    visibleTasks: [],
    filters: {
      q: '',
      priority: '',
      assignee: '',
      myTasks: false
    }
  };

  const els = {
    boardName: document.getElementById('board-name'),
    boardDesc: document.getElementById('board-description'),
    boardRoleBadge: document.getElementById('board-role-badge'),
    memberAvatars: document.getElementById('board-member-avatars'),
    openMembersBtn: document.getElementById('open-members-btn'),
    openSettingsBtn: document.getElementById('open-board-settings-btn'),
    loading: document.getElementById('board-loading'),
    errorBox: document.getElementById('board-error'),
    errorMsg: document.getElementById('board-error-message'),
    columnsContainer: document.getElementById('kanban-columns'),
    filterSearch: document.getElementById('filter-search'),
    filterPriority: document.getElementById('filter-priority'),
    filterAssignee: document.getElementById('filter-assignee'),
    filterMyTasksBtn: document.getElementById('filter-my-tasks-btn'),
    filterResetBtn: document.getElementById('filter-reset-btn'),
    filterSummary: document.getElementById('filter-summary')
  };

  function isOwner() {
    return state.board && state.board.current_user_role === 'owner';
  }

  function hasActiveFilters() {
    return Boolean(
      state.filters.q || state.filters.priority || state.filters.assignee || state.filters.myTasks
    );
  }

  function getLastColumnId() {
    if (state.columns.length === 0) return null;
    const sorted = [...state.columns].sort((a, b) => a.position - b.position);
    return sorted[sorted.length - 1].id;
  }

  function renderBoardHeader() {
    document.title = `${state.board.name} — TaskBoard`;
    els.boardName.textContent = state.board.name;
    els.boardDesc.textContent = state.board.description || '';

    els.boardRoleBadge.hidden = false;
    els.boardRoleBadge.className = isOwner() ? 'badge badge-owner' : 'badge badge-member';
    els.boardRoleBadge.textContent = isOwner() ? 'Owner' : 'Member';

    els.openSettingsBtn.hidden = !isOwner();
    els.openMembersBtn.textContent = isOwner() ? 'Manage Members' : `Members (${state.members.length})`;

    const maxVisible = 5;
    const shown = state.members.slice(0, maxVisible);
    const overflow = state.members.length - shown.length;

    els.memberAvatars.innerHTML =
      shown
        .map(
          (m) => `
          <span
            class="avatar"
            style="background-color: ${utils.getAvatarColor(m.email || m.name)};"
            title="${utils.escapeHtml(m.name)} (${utils.escapeHtml(m.role)})"
          >${utils.escapeHtml(utils.getInitials(m.name))}</span>
        `
        )
        .join('') +
      (overflow > 0
        ? `<span class="avatar avatar-overflow" title="${overflow} more members">+${overflow}</span>`
        : '');
  }

  function renderAssigneeFilterOptions() {
    const previous = els.filterAssignee.value;
    els.filterAssignee.innerHTML =
      '<option value="">All Assignees</option><option value="unassigned">Unassigned</option>';

    state.members.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = String(m.id);
      opt.textContent = m.name;
      els.filterAssignee.appendChild(opt);
    });

    els.filterAssignee.value = previous;
  }

  function renderTaskCard(task, lastColumnId) {
    const overdue = utils.isTaskOverdue(task, lastColumnId);
    const priorityClass = `priority-${(task.priority || 'Medium').toLowerCase()}`;

    const dueHtml = task.due_date
      ? `<span class="due-chip ${overdue ? 'overdue' : ''}" title="Due date">${
          overdue ? '⚠ Overdue · ' : '📅 '
        }${utils.escapeHtml(utils.formatDate(task.due_date))}</span>`
      : '';

    const commentsHtml =
      Number(task.comment_count) > 0
        ? `<span class="comment-chip" title="${task.comment_count} comments">💬 ${task.comment_count}</span>`
        : '';

    const assigneeHtml = task.assignee_id
      ? `<span class="avatar avatar-sm" style="background-color: ${utils.getAvatarColor(
          task.assignee_email || task.assignee_name
        )};" title="Assigned to ${utils.escapeHtml(task.assignee_name)}">${utils.escapeHtml(
          utils.getInitials(task.assignee_name)
        )}</span>`
      : '';

    const moveOptions = state.columns
      .map(
        (col) =>
          `<option value="${col.id}" ${
            col.id === task.column_id ? 'selected' : ''
          }>Move to: ${utils.escapeHtml(col.name)}</option>`
      )
      .join('');

    return `
      <article
        class="task-card ${overdue ? 'is-overdue' : ''}"
        draggable="true"
        data-task-id="${task.id}"
        data-column-id="${task.column_id}"
        data-position="${task.position}"
        tabindex="0"
        aria-label="Task: ${utils.escapeHtml(task.title)}"
      >
        <div class="task-card-header">
          <h3 class="task-card-title">${utils.escapeHtml(task.title)}</h3>
          <span class="priority-badge ${priorityClass}">${utils.escapeHtml(task.priority)}</span>
        </div>
        ${
          task.description
            ? `<p class="task-card-desc">${utils.escapeHtml(task.description)}</p>`
            : ''
        }
        <div class="task-card-footer">
          <div class="task-meta-left">
            ${dueHtml}
            ${commentsHtml}
          </div>
          ${assigneeHtml}
        </div>
        <div class="task-move-row">
          <label class="sr-only" for="move-select-${task.id}">Move task to column</label>
          <select
            id="move-select-${task.id}"
            class="task-move-select"
            data-task-id="${task.id}"
            aria-label="Move ${utils.escapeHtml(task.title)} to column"
          >
            ${moveOptions}
          </select>
        </div>
      </article>
    `;
  }

  function renderColumns() {
    const sortedColumns = [...state.columns].sort((a, b) => a.position - b.position);
    const lastColumnId = getLastColumnId();
    const filtering = hasActiveFilters();

    els.filterResetBtn.hidden = !filtering;
    els.filterSummary.textContent = filtering
      ? `Showing ${state.visibleTasks.length} of ${state.allTasks.length} tasks`
      : `${state.allTasks.length} ${state.allTasks.length === 1 ? 'task' : 'tasks'}`;

    const columnsHtml = sortedColumns
      .map((col, idx) => {
        const colTasks = state.visibleTasks
          .filter((t) => t.column_id === col.id)
          .sort((a, b) => a.position - b.position);

        const totalInCol = state.allTasks.filter((t) => t.column_id === col.id).length;
        const countLabel = filtering ? `${colTasks.length}/${totalInCol}` : `${totalInCol}`;

        const tasksHtml =
          colTasks.length > 0
            ? colTasks.map((t) => renderTaskCard(t, lastColumnId)).join('')
            : `<div class="column-empty">${
                filtering ? 'No matching tasks' : 'No tasks yet. Add one below.'
              }</div>`;

        const deleteColBtn = isOwner()
          ? `<button type="button" class="btn btn-ghost btn-icon delete-col-btn" data-column-id="${col.id}" title="Delete column" aria-label="Delete column ${utils.escapeHtml(
              col.name
            )}" style="color: var(--danger);">🗑</button>`
          : '';

        const dotColor =
          idx === sortedColumns.length - 1
            ? '#059669'
            : idx === 0
              ? '#64748b'
              : '#4f46e5';

        return `
          <section class="kanban-column" data-column-id="${col.id}" aria-label="${utils.escapeHtml(
          col.name
        )} column">
            <header class="column-header" draggable="true" title="Drag to reorder column">
              <div class="column-title-group">
                <span class="column-status-dot" style="background-color: ${dotColor};" aria-hidden="true"></span>
                <h2 class="column-title">${utils.escapeHtml(col.name)}</h2>
                <span class="column-count">${countLabel}</span>
              </div>
              <div class="column-actions">
                <button
                  type="button"
                  class="btn btn-ghost btn-icon move-col-left-btn"
                  data-column-id="${col.id}"
                  ${idx === 0 ? 'disabled' : ''}
                  title="Move column left"
                  aria-label="Move ${utils.escapeHtml(col.name)} left"
                >←</button>
                <button
                  type="button"
                  class="btn btn-ghost btn-icon move-col-right-btn"
                  data-column-id="${col.id}"
                  ${idx === sortedColumns.length - 1 ? 'disabled' : ''}
                  title="Move column right"
                  aria-label="Move ${utils.escapeHtml(col.name)} right"
                >→</button>
                <button
                  type="button"
                  class="btn btn-ghost btn-icon rename-col-btn"
                  data-column-id="${col.id}"
                  title="Rename column"
                  aria-label="Rename ${utils.escapeHtml(col.name)}"
                >✎</button>
                ${deleteColBtn}
              </div>
            </header>

            <div class="column-task-list" data-column-id="${col.id}">
              ${tasksHtml}
            </div>

            <footer class="column-footer">
              <form class="quick-add-form" data-column-id="${col.id}">
                <label class="sr-only" for="quick-add-${col.id}">Add task to ${utils.escapeHtml(
          col.name
        )}</label>
                <input
                  id="quick-add-${col.id}"
                  type="text"
                  class="quick-add-input"
                  placeholder="+ Add a task..."
                  maxlength="160"
                />
                <button type="submit" class="btn btn-primary btn-sm">Add</button>
              </form>
            </footer>
          </section>
        `;
      })
      .join('');

    const addColumnHtml = `
      <div class="add-column-panel">
        <form id="add-column-form" class="add-column-form">
          <label class="form-label" for="new-column-name" style="font-size: 0.8rem;">Add Column</label>
          <input
            id="new-column-name"
            type="text"
            class="form-control"
            placeholder="e.g., QA Review"
            maxlength="60"
            style="min-height: 34px;"
          />
          <div class="add-column-actions">
            <button type="submit" class="btn btn-secondary btn-sm">+ Add Column</button>
          </div>
        </form>
      </div>
    `;

    els.columnsContainer.innerHTML = columnsHtml + addColumnHtml;
  }

  async function applyFilters() {
    if (!hasActiveFilters()) {
      state.visibleTasks = [...state.allTasks];
      renderColumns();
      return;
    }

    const assigneeParam = state.filters.myTasks ? 'me' : state.filters.assignee;
    try {
      const res = await api.boards.searchTasks(boardId, {
        q: state.filters.q,
        priority: state.filters.priority,
        assignee: assigneeParam
      });
      state.visibleTasks = res.tasks || [];
      renderColumns();
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  async function refreshBoard() {
    const data = await api.boards.get(boardId);
    state.board = data.board;
    state.members = data.members || [];
    state.columns = data.columns || [];
    state.allTasks = data.tasks || [];

    renderBoardHeader();
    renderAssigneeFilterOptions();
    await applyFilters();
  }

  async function loadInitialBoard() {
    if (!Number.isInteger(boardId) || boardId <= 0) {
      els.loading.hidden = true;
      els.errorMsg.textContent = 'Invalid board ID in URL.';
      els.errorBox.hidden = false;
      return;
    }

    try {
      const [meData] = await Promise.all([api.auth.me(), refreshBoard()]);
      state.user = meData.user;
      api.setSession(api.getToken(), meData.user);
      utils.renderNavUser(state.user);

      els.loading.hidden = true;
      els.columnsContainer.hidden = false;
    } catch (err) {
      els.loading.hidden = true;
      els.errorMsg.textContent = err.message;
      els.errorBox.hidden = false;
    }
  }

  // Members Modal Logic
  function renderMembersModal() {
    const inviteForm = document.getElementById('invite-member-form');
    const readonlyNote = document.getElementById('members-readonly-note');
    const listEl = document.getElementById('members-list');
    document.getElementById('invite-error').textContent = '';

    inviteForm.hidden = !isOwner();
    readonlyNote.hidden = isOwner();

    listEl.innerHTML = state.members
      .map((m) => {
        const isMemberOwner = m.role === 'owner';
        const removeBtn =
          isOwner() && !isMemberOwner
            ? `<button type="button" class="btn btn-ghost btn-sm remove-member-btn" data-user-id="${m.id}" data-user-name="${utils.escapeHtml(
                m.name
              )}" style="color: var(--danger);">Remove</button>`
            : '';

        return `
          <div class="member-row">
            <div class="member-info">
              <span class="avatar" style="background-color: ${utils.getAvatarColor(
                m.email || m.name
              )};">${utils.escapeHtml(utils.getInitials(m.name))}</span>
              <div class="member-details">
                <div class="member-name">${utils.escapeHtml(m.name)}</div>
                <div class="member-email">${utils.escapeHtml(m.email)}</div>
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <span class="badge ${isMemberOwner ? 'badge-owner' : 'badge-member'}">${
          isMemberOwner ? 'Owner' : 'Member'
        }</span>
              ${removeBtn}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function openMembersModal() {
    renderMembersModal();
    utils.openModal('members-modal');
  }

  // Column Reorder Helpers
  async function moveColumnByDelta(columnId, delta) {
    const sorted = [...state.columns].sort((a, b) => a.position - b.position);
    const currentIndex = sorted.findIndex((c) => c.id === columnId);
    const targetIndex = currentIndex + delta;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= sorted.length) return;

    try {
      const res = await api.columns.update(columnId, { position: targetIndex });
      state.columns = res.columns;
      renderColumns();
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  // Drag & Drop Callbacks
  async function handleTaskDrop(movedTaskId, targetColumnId, afterTaskId) {
    const task = state.allTasks.find((t) => t.id === movedTaskId);
    if (!task) return;

    // Calculate exact 0-indexed position in full column list (excluding moved task)
    const targetSiblings = state.allTasks
      .filter((t) => t.column_id === targetColumnId && t.id !== movedTaskId)
      .sort((a, b) => a.position - b.position);

    let targetPosition = targetSiblings.length;
    if (afterTaskId !== null) {
      const idx = targetSiblings.findIndex((t) => t.id === afterTaskId);
      if (idx !== -1) {
        targetPosition = idx;
      }
    }

    if (task.column_id === targetColumnId && task.position === targetPosition) {
      return;
    }

    try {
      await api.tasks.move(movedTaskId, targetColumnId, targetPosition);
      await refreshBoard();
    } catch (err) {
      utils.showToast(err.message, 'error');
      await refreshBoard();
    }
  }

  async function handleColumnDrop(draggedColumnId, targetColumnId) {
    const sorted = [...state.columns].sort((a, b) => a.position - b.position);
    const targetCol = sorted.find((c) => c.id === targetColumnId);
    if (!targetCol) return;

    try {
      const res = await api.columns.update(draggedColumnId, { position: targetCol.position });
      state.columns = res.columns;
      renderColumns();
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  // Bind Global & Delegated Events
  utils.bindModalCloseHandlers();
  window.TaskModal.bindEvents();
  window.DragDropManager.bindDragAndDrop(els.columnsContainer, {
    onTaskDrop: handleTaskDrop,
    onColumnDrop: handleColumnDrop
  });

  document.getElementById('logout-btn').addEventListener('click', () => api.logout());
  els.openMembersBtn.addEventListener('click', openMembersModal);
  els.memberAvatars.addEventListener('click', openMembersModal);
  els.memberAvatars.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openMembersModal();
    }
  });

  // Board Settings Modal (Owner)
  els.openSettingsBtn.addEventListener('click', () => {
    document.getElementById('settings-board-name').value = state.board.name;
    document.getElementById('settings-board-desc').value = state.board.description || '';
    document.getElementById('settings-board-name-error').textContent = '';
    utils.openModal('board-settings-modal');
  });

  document.getElementById('board-settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameInput = document.getElementById('settings-board-name');
    const descInput = document.getElementById('settings-board-desc');
    const errEl = document.getElementById('settings-board-name-error');
    const name = nameInput.value.trim();

    if (!name) {
      errEl.textContent = 'Board name is required.';
      return;
    }
    errEl.textContent = '';

    const saveBtn = document.getElementById('save-board-settings-btn');
    utils.setButtonLoading(saveBtn, true, 'Saving...');

    try {
      const res = await api.boards.update(boardId, {
        name,
        description: descInput.value.trim()
      });
      state.board = { ...state.board, ...res.board };
      renderBoardHeader();
      utils.closeModal('board-settings-modal');
      utils.showToast('Board settings updated.', 'success');
    } catch (err) {
      utils.showToast(err.message, 'error');
    } finally {
      utils.setButtonLoading(saveBtn, false);
    }
  });

  document.getElementById('delete-board-btn').addEventListener('click', async () => {
    const confirmed = await utils.showConfirm({
      title: 'Delete Board',
      message: `Delete "${state.board.name}" permanently? All columns, tasks, and comments will be removed.`,
      confirmText: 'Delete Board'
    });
    if (!confirmed) return;

    try {
      await api.boards.remove(boardId);
      window.location.replace('/dashboard.html');
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  });

  // Invite & Remove Members
  document.getElementById('invite-member-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const emailInput = document.getElementById('invite-email-input');
    const errEl = document.getElementById('invite-error');
    const email = emailInput.value.trim();

    if (!email) {
      errEl.textContent = 'Please enter a user email address.';
      return;
    }
    errEl.textContent = '';

    const btn = document.getElementById('invite-member-btn');
    utils.setButtonLoading(btn, true, 'Inviting...');

    try {
      await api.boards.addMember(boardId, email);
      emailInput.value = '';
      await refreshBoard();
      renderMembersModal();
      utils.showToast('Member added to board.', 'success');
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      utils.setButtonLoading(btn, false);
    }
  });

  document.getElementById('members-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('.remove-member-btn');
    if (!btn) return;
    const targetUserId = Number(btn.dataset.userId);
    const targetName = btn.dataset.userName;

    const confirmed = await utils.showConfirm({
      title: 'Remove Member',
      message: `Remove ${targetName} from this board? Any tasks assigned to them will be unassigned.`,
      confirmText: 'Remove Member'
    });
    if (!confirmed) return;

    try {
      await api.boards.removeMember(boardId, targetUserId);
      await refreshBoard();
      renderMembersModal();
      utils.showToast(`${targetName} removed from board.`, 'success');
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  });

  // Rename Column Modal
  document.getElementById('column-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const colId = Number(document.getElementById('column-edit-id').value);
    const nameInput = document.getElementById('column-name-input');
    const errEl = document.getElementById('column-name-error');
    const name = nameInput.value.trim();

    if (!name) {
      errEl.textContent = 'Column name is required.';
      return;
    }
    errEl.textContent = '';

    const btn = document.getElementById('column-save-btn');
    utils.setButtonLoading(btn, true, 'Saving...');

    try {
      const res = await api.columns.update(colId, { name });
      state.columns = res.columns;
      utils.closeModal('column-modal');
      renderColumns();
      utils.showToast('Column renamed.', 'success');
    } catch (err) {
      utils.showToast(err.message, 'error');
    } finally {
      utils.setButtonLoading(btn, false);
    }
  });

  // Search & Filter Events
  const debouncedSearch = utils.debounce(() => {
    state.filters.q = els.filterSearch.value.trim();
    applyFilters();
  }, 220);

  els.filterSearch.addEventListener('input', debouncedSearch);

  els.filterPriority.addEventListener('change', () => {
    state.filters.priority = els.filterPriority.value;
    applyFilters();
  });

  els.filterAssignee.addEventListener('change', () => {
    state.filters.assignee = els.filterAssignee.value;
    if (state.filters.assignee && state.filters.myTasks) {
      state.filters.myTasks = false;
      els.filterMyTasksBtn.classList.remove('active');
    }
    applyFilters();
  });

  els.filterMyTasksBtn.addEventListener('click', () => {
    state.filters.myTasks = !state.filters.myTasks;
    els.filterMyTasksBtn.classList.toggle('active', state.filters.myTasks);
    if (state.filters.myTasks) {
      state.filters.assignee = '';
      els.filterAssignee.value = '';
    }
    applyFilters();
  });

  els.filterResetBtn.addEventListener('click', () => {
    state.filters = { q: '', priority: '', assignee: '', myTasks: false };
    els.filterSearch.value = '';
    els.filterPriority.value = '';
    els.filterAssignee.value = '';
    els.filterMyTasksBtn.classList.remove('active');
    applyFilters();
  });

  // Delegated Column & Task Interactions
  els.columnsContainer.addEventListener('submit', async (e) => {
    // Quick-add task form
    const quickForm = e.target.closest('.quick-add-form');
    if (quickForm) {
      e.preventDefault();
      const columnId = Number(quickForm.dataset.columnId);
      const input = quickForm.querySelector('.quick-add-input');
      const title = input.value.trim();
      if (!title) {
        input.focus();
        return;
      }

      const submitBtn = quickForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;

      try {
        await api.tasks.create(columnId, { title });
        input.value = '';
        await refreshBoard();
        utils.showToast('Task added.', 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      } finally {
        submitBtn.disabled = false;
      }
      return;
    }

    // Add column form
    if (e.target.id === 'add-column-form') {
      e.preventDefault();
      const input = document.getElementById('new-column-name');
      const name = input.value.trim();
      if (!name) {
        input.focus();
        return;
      }

      try {
        await api.columns.create(boardId, name);
        input.value = '';
        await refreshBoard();
        utils.showToast('Column added.', 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    }
  });

  els.columnsContainer.addEventListener('click', async (e) => {
    const leftBtn = e.target.closest('.move-col-left-btn');
    if (leftBtn) {
      await moveColumnByDelta(Number(leftBtn.dataset.columnId), -1);
      return;
    }

    const rightBtn = e.target.closest('.move-col-right-btn');
    if (rightBtn) {
      await moveColumnByDelta(Number(rightBtn.dataset.columnId), 1);
      return;
    }

    const renameBtn = e.target.closest('.rename-col-btn');
    if (renameBtn) {
      const colId = Number(renameBtn.dataset.columnId);
      const col = state.columns.find((c) => c.id === colId);
      if (col) {
        document.getElementById('column-edit-id').value = String(col.id);
        document.getElementById('column-name-input').value = col.name;
        document.getElementById('column-name-error').textContent = '';
        utils.openModal('column-modal');
      }
      return;
    }

    const delColBtn = e.target.closest('.delete-col-btn');
    if (delColBtn) {
      const colId = Number(delColBtn.dataset.columnId);
      const col = state.columns.find((c) => c.id === colId);
      if (!col) return;

      const confirmed = await utils.showConfirm({
        title: 'Delete Column',
        message: `Delete column "${col.name}"? Columns containing tasks cannot be deleted until tasks are moved or removed.`,
        confirmText: 'Delete Column'
      });
      if (!confirmed) return;

      try {
        await api.columns.remove(colId);
        await refreshBoard();
        utils.showToast('Column deleted.', 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
      return;
    }

    // Ignore clicks on the accessible "Move to" select control
    if (e.target.closest('.task-move-select')) {
      return;
    }

    const taskCard = e.target.closest('.task-card');
    if (taskCard) {
      window.TaskModal.open(Number(taskCard.dataset.taskId));
    }
  });

  // Keyboard support for opening task card
  els.columnsContainer.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest('.task-card');
      if (card && e.target === card) {
        e.preventDefault();
        window.TaskModal.open(Number(card.dataset.taskId));
      }
    }
  });

  // Accessible "Move to..." dropdown handler
  els.columnsContainer.addEventListener('change', async (e) => {
    const select = e.target.closest('.task-move-select');
    if (!select) return;

    const taskId = Number(select.dataset.taskId);
    const targetColumnId = Number(select.value);
    const task = state.allTasks.find((t) => t.id === taskId);
    if (!task || task.column_id === targetColumnId) return;

    const targetEndPos = state.allTasks.filter((t) => t.column_id === targetColumnId).length;
    try {
      await api.tasks.move(taskId, targetColumnId, targetEndPos);
      await refreshBoard();
      utils.showToast('Task moved.', 'success');
    } catch (err) {
      utils.showToast(err.message, 'error');
      await refreshBoard();
    }
  });

  window.BoardApp = {
    state,
    refreshBoard
  };

  loadInitialBoard();
})();

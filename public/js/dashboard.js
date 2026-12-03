/**
 * Dashboard page controller: lists boards, creates/renames/deletes boards.
 */
(function () {
  if (!api.requireAuthOrRedirect()) return;

  const state = {
    user: api.getStoredUser(),
    boards: []
  };

  const els = {
    loading: document.getElementById('boards-loading'),
    empty: document.getElementById('boards-empty'),
    grid: document.getElementById('boards-grid'),
    form: document.getElementById('board-form'),
    formId: document.getElementById('board-form-id'),
    modalTitle: document.getElementById('board-modal-title'),
    nameInput: document.getElementById('board-name-input'),
    nameError: document.getElementById('board-name-error'),
    descInput: document.getElementById('board-desc-input'),
    submitBtn: document.getElementById('board-form-submit')
  };

  function renderBoards() {
    els.loading.hidden = true;

    if (state.boards.length === 0) {
      els.grid.hidden = true;
      els.empty.hidden = false;
      return;
    }

    els.empty.hidden = true;
    els.grid.hidden = false;

    els.grid.innerHTML = state.boards
      .map((board) => {
        const isOwner = board.current_user_role === 'owner';
        const roleBadge = isOwner
          ? '<span class="badge badge-owner">Owner</span>'
          : '<span class="badge badge-member">Member</span>';

        const ownerActions = isOwner
          ? `
            <div class="board-card-actions">
              <button
                type="button"
                class="btn btn-ghost btn-icon edit-board-btn"
                data-board-id="${board.id}"
                title="Rename board"
                aria-label="Rename board ${utils.escapeHtml(board.name)}"
              >✎</button>
              <button
                type="button"
                class="btn btn-ghost btn-icon delete-board-btn"
                data-board-id="${board.id}"
                title="Delete board"
                aria-label="Delete board ${utils.escapeHtml(board.name)}"
                style="color: var(--danger);"
              >🗑</button>
            </div>
          `
          : '';

        const desc = board.description
          ? utils.escapeHtml(board.description)
          : '<span style="color: var(--text-muted); font-style: italic;">No description</span>';

        const taskLabel = board.task_count === 1 ? '1 task' : `${board.task_count} tasks`;
        const memberLabel = board.member_count === 1 ? '1 member' : `${board.member_count} members`;

        return `
          <article class="board-card" data-board-id="${board.id}" tabindex="0" role="link" aria-label="Open board ${utils.escapeHtml(board.name)}">
            <div>
              <div class="board-card-top">
                <h2 class="board-card-title">${utils.escapeHtml(board.name)}</h2>
                ${ownerActions}
              </div>
              <p class="board-card-desc">${desc}</p>
            </div>
            <div class="board-card-meta">
              <div class="board-card-stats">
                <span class="stat-chip">${taskLabel}</span>
                <span class="stat-chip">${memberLabel}</span>
              </div>
              ${roleBadge}
            </div>
          </article>
        `;
      })
      .join('');
  }

  function openCreateModal() {
    els.formId.value = '';
    els.modalTitle.textContent = 'Create Board';
    els.submitBtn.textContent = 'Create Board';
    els.submitBtn.dataset.originalText = 'Create Board';
    els.nameInput.value = '';
    els.descInput.value = '';
    els.nameError.textContent = '';
    els.nameInput.classList.remove('is-invalid');
    utils.openModal('board-modal');
  }

  function openEditModal(board) {
    els.formId.value = String(board.id);
    els.modalTitle.textContent = 'Rename Board';
    els.submitBtn.textContent = 'Save Changes';
    els.submitBtn.dataset.originalText = 'Save Changes';
    els.nameInput.value = board.name;
    els.descInput.value = board.description || '';
    els.nameError.textContent = '';
    els.nameInput.classList.remove('is-invalid');
    utils.openModal('board-modal');
  }

  async function handleDeleteBoard(board) {
    const confirmed = await utils.showConfirm({
      title: 'Delete Board',
      message: `Delete "${board.name}"? This permanently removes all columns, tasks, and comments on this board.`,
      confirmText: 'Delete Board'
    });
    if (!confirmed) return;

    try {
      await api.boards.remove(board.id);
      state.boards = state.boards.filter((b) => b.id !== board.id);
      renderBoards();
      utils.showToast('Board deleted.', 'success');
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  async function loadDashboard() {
    try {
      const [meData, boardsData] = await Promise.all([api.auth.me(), api.boards.list()]);
      state.user = meData.user;
      api.setSession(api.getToken(), meData.user);
      utils.renderNavUser(state.user);

      state.boards = boardsData.boards || [];
      renderBoards();
    } catch (err) {
      els.loading.hidden = true;
      utils.showToast(err.message, 'error');
    }
  }

  // Event Bindings
  utils.bindModalCloseHandlers();

  document.getElementById('logout-btn').addEventListener('click', () => api.logout());
  document.getElementById('open-create-board-btn').addEventListener('click', openCreateModal);
  document.getElementById('empty-create-board-btn').addEventListener('click', openCreateModal);

  els.grid.addEventListener('click', (e) => {
    const editBtn = e.target.closest('.edit-board-btn');
    if (editBtn) {
      e.stopPropagation();
      const board = state.boards.find((b) => b.id === Number(editBtn.dataset.boardId));
      if (board) openEditModal(board);
      return;
    }

    const deleteBtn = e.target.closest('.delete-board-btn');
    if (deleteBtn) {
      e.stopPropagation();
      const board = state.boards.find((b) => b.id === Number(deleteBtn.dataset.boardId));
      if (board) handleDeleteBoard(board);
      return;
    }

    const card = e.target.closest('.board-card');
    if (card) {
      window.location.href = `/board.html?id=${card.dataset.boardId}`;
    }
  });

  els.grid.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest('.board-card');
      if (card && e.target === card) {
        e.preventDefault();
        window.location.href = `/board.html?id=${card.dataset.boardId}`;
      }
    }
  });

  els.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = els.nameInput.value.trim();
    const description = els.descInput.value.trim();

    if (!name) {
      els.nameError.textContent = 'Board name is required.';
      els.nameInput.classList.add('is-invalid');
      return;
    }

    els.nameError.textContent = '';
    els.nameInput.classList.remove('is-invalid');

    const editingId = els.formId.value ? Number(els.formId.value) : null;
    utils.setButtonLoading(els.submitBtn, true, editingId ? 'Saving...' : 'Creating...');

    try {
      if (editingId) {
        const res = await api.boards.update(editingId, { name, description });
        state.boards = state.boards.map((b) =>
          b.id === editingId ? { ...b, name: res.board.name, description: res.board.description } : b
        );
        utils.showToast('Board updated.', 'success');
      } else {
        const res = await api.boards.create({ name, description });
        const created = {
          ...res.board,
          task_count: 0,
          member_count: res.members.length,
          column_count: res.columns.length
        };
        state.boards.unshift(created);
        utils.showToast('Board created with default columns.', 'success');
      }

      utils.closeModal('board-modal');
      renderBoards();
    } catch (err) {
      utils.showToast(err.message, 'error');
    } finally {
      utils.setButtonLoading(els.submitBtn, false);
    }
  });

  loadDashboard();
})();

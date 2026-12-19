/**
 * Dashboard page controller: lists boards, sidebar scope filtering,
 * KPI summary strip, and create/rename/delete board modals.
 */
(function () {
  if (!api.requireAuthOrRedirect()) return;

  const BOARD_ACCENTS = [
    '#4f46e5',
    '#2563eb',
    '#059669',
    '#d97706',
    '#7c3aed',
    '#0891b2'
  ];

  const state = {
    user: api.getStoredUser(),
    boards: [],
    scope: 'all', // 'all' | 'owned' | 'shared'
    query: ''
  };

  const els = {
    loading: document.getElementById('boards-loading'),
    empty: document.getElementById('boards-empty'),
    emptyHeading: document.getElementById('empty-state-heading'),
    emptyCopy: document.getElementById('empty-state-copy'),
    emptyCta: document.getElementById('empty-create-board-btn'),
    grid: document.getElementById('boards-grid'),
    statsStrip: document.getElementById('dashboard-stats'),
    statTotalBoards: document.getElementById('stat-total-boards'),
    statTotalTasks: document.getElementById('stat-total-tasks'),
    statOwnedBoards: document.getElementById('stat-owned-boards'),
    countAll: document.getElementById('count-all-boards'),
    countOwned: document.getElementById('count-owned-boards'),
    countShared: document.getElementById('count-shared-boards'),
    viewTitle: document.getElementById('dashboard-view-title'),
    searchInput: document.getElementById('dashboard-board-search'),
    sidebar: document.getElementById('dashboard-sidebar'),
    sidebarBackdrop: document.getElementById('sidebar-backdrop'),
    form: document.getElementById('board-form'),
    formId: document.getElementById('board-form-id'),
    modalTitle: document.getElementById('board-modal-title'),
    nameInput: document.getElementById('board-name-input'),
    nameError: document.getElementById('board-name-error'),
    descInput: document.getElementById('board-desc-input'),
    submitBtn: document.getElementById('board-form-submit')
  };

  function getFilteredBoards() {
    return state.boards.filter((board) => {
      if (state.scope === 'owned' && board.current_user_role !== 'owner') return false;
      if (state.scope === 'shared' && board.current_user_role === 'owner') return false;
      if (state.query) {
        const q = state.query.toLowerCase();
        const hay = `${board.name} ${board.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function updateSummaryCounts() {
    const ownedCount = state.boards.filter((b) => b.current_user_role === 'owner').length;
    const sharedCount = state.boards.length - ownedCount;
    const totalTasks = state.boards.reduce((acc, b) => acc + Number(b.task_count || 0), 0);

    els.countAll.textContent = String(state.boards.length);
    els.countOwned.textContent = String(ownedCount);
    els.countShared.textContent = String(sharedCount);

    els.statTotalBoards.textContent = String(state.boards.length);
    els.statTotalTasks.textContent = String(totalTasks);
    els.statOwnedBoards.textContent = String(ownedCount);
    els.statsStrip.hidden = state.boards.length === 0;
  }

  function renderBoards() {
    els.loading.hidden = true;
    updateSummaryCounts();

    const titles = {
      all: 'Your Boards',
      owned: 'Boards Owned by You',
      shared: 'Shared with You'
    };
    els.viewTitle.textContent = titles[state.scope] || 'Your Boards';

    const visibleBoards = getFilteredBoards();

    if (visibleBoards.length === 0) {
      els.grid.hidden = true;
      els.empty.hidden = false;

      if (state.boards.length === 0) {
        els.emptyHeading.textContent = 'No boards yet';
        els.emptyCopy.textContent =
          'Create your first Kanban board to organize tasks, invite teammates, and track progress.';
        els.emptyCta.hidden = false;
      } else {
        els.emptyHeading.textContent = 'No matching boards';
        els.emptyCopy.textContent =
          'Try adjusting your search query or switching to "All Boards" in the sidebar.';
        els.emptyCta.hidden = true;
      }
      return;
    }

    els.empty.hidden = true;
    els.grid.hidden = false;

    els.grid.innerHTML = visibleBoards
      .map((board) => {
        const isOwner = board.current_user_role === 'owner';
        const accent = BOARD_ACCENTS[board.id % BOARD_ACCENTS.length];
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
            <div class="board-card-accent" style="background-color: ${accent};"></div>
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

  function closeSidebar() {
    els.sidebar.classList.remove('open');
    els.sidebarBackdrop.classList.remove('open');
  }

  function openCreateModal() {
    closeSidebar();
    els.formId.value = '';
    els.modalTitle.textContent = 'Create Board';
    els.submitBtn.textContent = 'Create Board';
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
  document.getElementById('sidebar-create-board-btn').addEventListener('click', openCreateModal);
  document.getElementById('empty-create-board-btn').addEventListener('click', openCreateModal);

  document.getElementById('open-sidebar-btn').addEventListener('click', () => {
    els.sidebar.classList.add('open');
    els.sidebarBackdrop.classList.add('open');
  });
  document.getElementById('close-sidebar-btn').addEventListener('click', closeSidebar);
  els.sidebarBackdrop.addEventListener('click', closeSidebar);

  document.querySelectorAll('[data-board-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-board-scope]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.scope = btn.dataset.boardScope;
      closeSidebar();
      renderBoards();
    });
  });

  els.searchInput.addEventListener(
    'input',
    utils.debounce(() => {
      state.query = els.searchInput.value.trim();
      renderBoards();
    }, 160)
  );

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

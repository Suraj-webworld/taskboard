/**
 * Task Details Modal: view/edit task fields, move column, delete task,
 * add/delete comments, and inspect activity log.
 */
(function () {
  const els = {
    form: document.getElementById('task-detail-form'),
    idInput: document.getElementById('task-id-input'),
    titleInput: document.getElementById('task-title-input'),
    titleError: document.getElementById('task-title-error'),
    descInput: document.getElementById('task-desc-input'),
    priorityInput: document.getElementById('task-priority-input'),
    dueInput: document.getElementById('task-due-input'),
    assigneeInput: document.getElementById('task-assignee-input'),
    columnInput: document.getElementById('task-column-input'),
    saveBtn: document.getElementById('save-task-btn'),
    deleteBtn: document.getElementById('delete-task-btn'),
    commentsCount: document.getElementById('task-comments-count'),
    commentsList: document.getElementById('task-comments-list'),
    commentForm: document.getElementById('comment-form'),
    commentInput: document.getElementById('comment-input'),
    postCommentBtn: document.getElementById('post-comment-btn'),
    activityList: document.getElementById('task-activity-list')
  };

  let currentTaskDetail = null;
  let currentComments = [];
  let currentActivity = [];

  function populateDropdowns(members, columns, task) {
    els.assigneeInput.innerHTML = '<option value="">Unassigned</option>';
    members.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = String(m.id);
      opt.textContent = `${m.name} (${m.role})`;
      els.assigneeInput.appendChild(opt);
    });
    els.assigneeInput.value = task.assignee_id ? String(task.assignee_id) : '';

    els.columnInput.innerHTML = '';
    columns.forEach((col) => {
      const opt = document.createElement('option');
      opt.value = String(col.id);
      opt.textContent = col.name;
      els.columnInput.appendChild(opt);
    });
    els.columnInput.value = String(task.column_id);
  }

  function renderComments(currentUserId) {
    els.commentsCount.textContent = String(currentComments.length);

    if (currentComments.length === 0) {
      els.commentsList.innerHTML =
        '<p style="margin: 0; font-size: 0.82rem; color: var(--text-muted);">No comments yet. Start the discussion below.</p>';
      return;
    }

    els.commentsList.innerHTML = currentComments
      .map((c) => {
        const isAuthor = Number(c.user_id) === Number(currentUserId);
        const deleteBtn = isAuthor
          ? `<button type="button" class="btn btn-ghost btn-sm delete-comment-btn" data-comment-id="${c.id}" style="color: var(--danger); height: 24px; padding: 0 0.45rem;">Delete</button>`
          : '';

        return `
          <div class="comment-item">
            <div class="comment-header">
              <div class="comment-author">
                <span class="avatar avatar-sm" style="background-color: ${utils.getAvatarColor(
                  c.author_email || c.author_name
                )};">${utils.escapeHtml(utils.getInitials(c.author_name))}</span>
                <span>${utils.escapeHtml(c.author_name)}</span>
                <span class="comment-time">${utils.escapeHtml(
                  utils.formatDateTime(c.created_at)
                )}</span>
              </div>
              ${deleteBtn}
            </div>
            <p class="comment-body">${utils.escapeHtml(c.content)}</p>
          </div>
        `;
      })
      .join('');
  }

  function renderActivity() {
    if (currentActivity.length === 0) {
      els.activityList.innerHTML =
        '<p style="margin: 0; font-size: 0.8rem; color: var(--text-muted);">No activity recorded.</p>';
      return;
    }

    els.activityList.innerHTML = currentActivity
      .map(
        (item) => `
          <div class="activity-item">
            <span><strong>${utils.escapeHtml(item.actor_name)}</strong> — ${utils.escapeHtml(
          item.action
        )}</span>
            <span class="comment-time">${utils.escapeHtml(
              utils.formatDateTime(item.created_at)
            )}</span>
          </div>
        `
      )
      .join('');
  }

  async function openTaskModal(taskId) {
    const appState = window.BoardApp.state;
    els.titleError.textContent = '';
    els.titleInput.classList.remove('is-invalid');
    els.commentInput.value = '';
    utils.openModal('task-modal');

    try {
      const data = await api.tasks.get(taskId);
      currentTaskDetail = data.task;
      currentComments = data.comments || [];
      currentActivity = data.activity || [];

      els.idInput.value = String(data.task.id);
      els.titleInput.value = data.task.title;
      els.descInput.value = data.task.description || '';
      els.priorityInput.value = data.task.priority || 'Medium';
      els.dueInput.value = data.task.due_date || '';

      populateDropdowns(appState.members, appState.columns, data.task);
      renderComments(appState.user.id);
      renderActivity();
    } catch (err) {
      utils.closeModal('task-modal');
      utils.showToast(err.message, 'error');
    }
  }

  function bindTaskModalEvents() {
    els.form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentTaskDetail) return;

      const title = els.titleInput.value.trim();
      if (!title) {
        els.titleError.textContent = 'Task title is required.';
        els.titleInput.classList.add('is-invalid');
        return;
      }
      els.titleError.textContent = '';
      els.titleInput.classList.remove('is-invalid');

      const taskId = Number(els.idInput.value);
      const targetColumnId = Number(els.columnInput.value);
      const payload = {
        title,
        description: els.descInput.value.trim(),
        priority: els.priorityInput.value,
        dueDate: els.dueInput.value || null,
        assigneeId: els.assigneeInput.value ? Number(els.assigneeInput.value) : null
      };

      utils.setButtonLoading(els.saveBtn, true, 'Saving...');

      try {
        await api.tasks.update(taskId, payload);

        if (targetColumnId !== currentTaskDetail.column_id) {
          const targetTasksCount = window.BoardApp.state.allTasks.filter(
            (t) => t.column_id === targetColumnId
          ).length;
          await api.tasks.move(taskId, targetColumnId, targetTasksCount);
        }

        await window.BoardApp.refreshBoard();
        const refreshed = await api.tasks.get(taskId);
        currentTaskDetail = refreshed.task;
        currentComments = refreshed.comments || [];
        currentActivity = refreshed.activity || [];
        renderComments(window.BoardApp.state.user.id);
        renderActivity();
        utils.showToast('Task updated.', 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      } finally {
        utils.setButtonLoading(els.saveBtn, false);
      }
    });

    els.deleteBtn.addEventListener('click', async () => {
      if (!currentTaskDetail) return;
      const confirmed = await utils.showConfirm({
        title: 'Delete Task',
        message: `Delete "${currentTaskDetail.title}"? This action cannot be undone.`,
        confirmText: 'Delete Task'
      });
      if (!confirmed) return;

      try {
        await api.tasks.remove(currentTaskDetail.id);
        utils.closeModal('task-modal');
        await window.BoardApp.refreshBoard();
        utils.showToast('Task deleted.', 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    });

    els.commentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentTaskDetail) return;

      const content = els.commentInput.value.trim();
      if (!content) {
        utils.showToast('Please enter a comment before posting.', 'error');
        return;
      }

      utils.setButtonLoading(els.postCommentBtn, true, 'Posting...');
      try {
        const res = await api.comments.create(currentTaskDetail.id, content);
        currentComments.push(res.comment);
        els.commentInput.value = '';
        renderComments(window.BoardApp.state.user.id);
        await window.BoardApp.refreshBoard();

        const detail = await api.tasks.get(currentTaskDetail.id);
        currentActivity = detail.activity || [];
        renderActivity();
        utils.showToast('Comment added.', 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      } finally {
        utils.setButtonLoading(els.postCommentBtn, false);
      }
    });

    els.commentsList.addEventListener('click', async (e) => {
      const btn = e.target.closest('.delete-comment-btn');
      if (!btn) return;

      const commentId = Number(btn.dataset.commentId);
      const confirmed = await utils.showConfirm({
        title: 'Delete Comment',
        message: 'Remove this comment permanently?',
        confirmText: 'Delete'
      });
      if (!confirmed) return;

      try {
        await api.comments.remove(commentId);
        currentComments = currentComments.filter((c) => c.id !== commentId);
        renderComments(window.BoardApp.state.user.id);
        await window.BoardApp.refreshBoard();
        utils.showToast('Comment deleted.', 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    });
  }

  window.TaskModal = {
    open: openTaskModal,
    bindEvents: bindTaskModalEvents
  };
})();

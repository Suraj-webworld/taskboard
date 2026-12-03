/**
 * Native HTML5 Drag and Drop handler for Task cards and Column reordering.
 */
(function () {
  let dragState = null; // { type: 'task' | 'column', id, sourceColumnId }
  let activeDropIndicator = null;

  function clearDropIndicators() {
    document.querySelectorAll('.drop-target-active').forEach((el) => {
      el.classList.remove('drop-target-active');
    });
    document.querySelectorAll('.column-drag-over').forEach((el) => {
      el.classList.remove('column-drag-over');
    });
    if (activeDropIndicator && activeDropIndicator.parentNode) {
      activeDropIndicator.remove();
    }
    activeDropIndicator = null;
  }

  function getOrCreateIndicator() {
    if (!activeDropIndicator) {
      activeDropIndicator = document.createElement('div');
      activeDropIndicator.className = 'drop-indicator';
    }
    return activeDropIndicator;
  }

  /**
   * Determine the card immediately after the cursor's Y position in a column list.
   */
  function getTaskAfterCursor(listEl, clientY) {
    const cards = [...listEl.querySelectorAll('.task-card:not(.is-dragging)')];
    let closest = { offset: Number.NEGATIVE_INFINITY, element: null };

    for (const card of cards) {
      const box = card.getBoundingClientRect();
      const offset = clientY - (box.top + box.height / 2);
      if (offset < 0 && offset > closest.offset) {
        closest = { offset, element: card };
      }
    }

    return closest.element;
  }

  function bindDragAndDrop(containerEl, callbacks) {
    // Task drag start / end (delegated on container)
    containerEl.addEventListener('dragstart', (e) => {
      const taskCard = e.target.closest('.task-card');
      if (taskCard) {
        e.stopPropagation();
        const taskId = Number(taskCard.dataset.taskId);
        const sourceColumnId = Number(taskCard.dataset.columnId);
        dragState = { type: 'task', id: taskId, sourceColumnId };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `task:${taskId}`);
        requestAnimationFrame(() => taskCard.classList.add('is-dragging'));
        return;
      }

      const colHeader = e.target.closest('.column-header');
      if (colHeader && !e.target.closest('button')) {
        const colEl = colHeader.closest('.kanban-column');
        if (!colEl) return;
        const columnId = Number(colEl.dataset.columnId);
        dragState = { type: 'column', id: columnId };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `column:${columnId}`);
        requestAnimationFrame(() => colEl.classList.add('column-dragging'));
      }
    });

    containerEl.addEventListener('dragend', () => {
      document.querySelectorAll('.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
      document
        .querySelectorAll('.column-dragging')
        .forEach((el) => el.classList.remove('column-dragging'));
      clearDropIndicators();
      dragState = null;
    });

    containerEl.addEventListener('dragover', (e) => {
      if (!dragState) return;

      if (dragState.type === 'task') {
        let listEl = e.target.closest('.column-task-list');
        if (!listEl) {
          const colEl = e.target.closest('.kanban-column');
          if (colEl) listEl = colEl.querySelector('.column-task-list');
        }
        if (!listEl) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';

        document.querySelectorAll('.drop-target-active').forEach((el) => {
          if (el !== listEl) el.classList.remove('drop-target-active');
        });
        listEl.classList.add('drop-target-active');

        const afterCard = e.target.closest('.column-task-list')
          ? getTaskAfterCursor(listEl, e.clientY)
          : null;
        const indicator = getOrCreateIndicator();
        if (afterCard) {
          listEl.insertBefore(indicator, afterCard);
        } else {
          listEl.appendChild(indicator);
        }
      } else if (dragState.type === 'column') {
        const colEl = e.target.closest('.kanban-column');
        if (!colEl || Number(colEl.dataset.columnId) === dragState.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';

        document.querySelectorAll('.column-drag-over').forEach((el) => {
          if (el !== colEl) el.classList.remove('column-drag-over');
        });
        colEl.classList.add('column-drag-over');
      }
    });

    containerEl.addEventListener('dragleave', (e) => {
      if (!dragState) return;
      if (dragState.type === 'task') {
        const listEl = e.target.closest('.column-task-list');
        if (listEl && !listEl.contains(e.relatedTarget)) {
          listEl.classList.remove('drop-target-active');
        }
      } else if (dragState.type === 'column') {
        const colEl = e.target.closest('.kanban-column');
        if (colEl && !colEl.contains(e.relatedTarget)) {
          colEl.classList.remove('column-drag-over');
        }
      }
    });

    containerEl.addEventListener('drop', async (e) => {
      if (!dragState) return;
      e.preventDefault();

      if (dragState.type === 'task') {
        let listEl = e.target.closest('.column-task-list');
        if (!listEl) {
          const colEl = e.target.closest('.kanban-column');
          if (colEl) listEl = colEl.querySelector('.column-task-list');
        }
        if (!listEl) {
          clearDropIndicators();
          return;
        }

        const targetColumnId = Number(listEl.dataset.columnId);
        const afterCard = e.target.closest('.column-task-list')
          ? getTaskAfterCursor(listEl, e.clientY)
          : null;
        const afterTaskId = afterCard ? Number(afterCard.dataset.taskId) : null;
        const movedTaskId = dragState.id;

        clearDropIndicators();
        dragState = null;

        await callbacks.onTaskDrop(movedTaskId, targetColumnId, afterTaskId);
      } else if (dragState.type === 'column') {
        const targetColEl = e.target.closest('.kanban-column');
        const draggedColumnId = dragState.id;
        clearDropIndicators();
        dragState = null;

        if (!targetColEl) return;
        const targetColumnId = Number(targetColEl.dataset.columnId);
        if (targetColumnId !== draggedColumnId) {
          await callbacks.onColumnDrop(draggedColumnId, targetColumnId);
        }
      }
    });
  }

  window.DragDropManager = { bindDragAndDrop };
})();

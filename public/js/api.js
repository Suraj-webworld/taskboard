/**
 * Centralized Fetch API client for TaskBoard.
 */
(function () {
  const TOKEN_KEY = 'taskboard_token';
  const USER_KEY = 'taskboard_user';
  const PENDING_VERIFICATION_KEY = 'taskboard_pending_verification';
  const PENDING_PASSWORD_RESET_KEY = 'taskboard_pending_password_reset';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function getStoredUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function setPendingVerification(info) {
    sessionStorage.setItem(PENDING_VERIFICATION_KEY, JSON.stringify(info));
  }

  function getPendingVerification() {
    try {
      const raw = sessionStorage.getItem(PENDING_VERIFICATION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function clearPendingVerification() {
    sessionStorage.removeItem(PENDING_VERIFICATION_KEY);
  }

  function setPendingPasswordReset(info) {
    sessionStorage.setItem(PENDING_PASSWORD_RESET_KEY, JSON.stringify(info));
  }

  function getPendingPasswordReset() {
    try {
      const raw = sessionStorage.getItem(PENDING_PASSWORD_RESET_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function clearPendingPasswordReset() {
    sessionStorage.removeItem(PENDING_PASSWORD_RESET_KEY);
  }

  function requireAuthOrRedirect() {
    const token = getToken();
    if (!token) {
      window.location.replace('/login.html');
      return null;
    }
    return token;
  }

  function logout() {
    clearSession();
    window.location.replace('/login.html');
  }

  async function request(endpoint, options = {}) {
    const headers = {
      ...(options.headers || {})
    };

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (!options.skipAuth) {
      const token = getToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    let response;
    try {
      response = await fetch(`/api${endpoint}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined
      });
    } catch (_) {
      throw new Error('Network error. Please verify the server is running.');
    }

    const data = await response.json().catch(() => ({}));

    if (response.status === 401 && !options.skipAuth) {
      const onAuthPage =
        window.location.pathname.endsWith('/login.html') ||
        window.location.pathname.endsWith('/register.html') ||
        window.location.pathname.endsWith('/verify-email.html');
      if (!onAuthPage) {
        clearSession();
        window.location.replace('/login.html');
      }
      const err = new Error(data?.error?.message || 'Unauthorized. Please log in again.');
      err.status = 401;
      err.details = data?.error?.details || null;
      err.code = data?.error?.details?.code || null;
      throw err;
    }

    if (!response.ok || data.success === false) {
      const err = new Error(data?.error?.message || `Request failed (${response.status})`);
      err.status = response.status;
      err.details = data?.error?.details || null;
      err.code = data?.error?.details?.code || null;
      throw err;
    }

    return data.data;
  }

  window.api = {
    getToken,
    getStoredUser,
    setSession,
    clearSession,
    setPendingVerification,
    getPendingVerification,
    clearPendingVerification,
    setPendingPasswordReset,
    getPendingPasswordReset,
    clearPendingPasswordReset,
    requireAuthOrRedirect,
    logout,
    auth: {
      register: (payload) =>
        request('/auth/register', { method: 'POST', body: payload, skipAuth: true }),
      login: (payload) =>
        request('/auth/login', { method: 'POST', body: payload, skipAuth: true }),
      verifyEmail: (payload) =>
        request('/auth/verify-email', { method: 'POST', body: payload, skipAuth: true }),
      resendVerification: (payload) =>
        request('/auth/resend-verification', { method: 'POST', body: payload, skipAuth: true }),
      changeVerificationEmail: ({ newEmail, verificationToken }) =>
        request('/auth/change-verification-email', {
          method: 'POST',
          body: { newEmail, verificationToken },
          headers: verificationToken ? { Authorization: `Bearer ${verificationToken}` } : {},
          skipAuth: true
        }),
      forgotPassword: (payload) =>
        request('/auth/forgot-password', { method: 'POST', body: payload, skipAuth: true }),
      verifyResetOtp: (payload) =>
        request('/auth/verify-reset-otp', { method: 'POST', body: payload, skipAuth: true }),
      resendResetOtp: (payload) =>
        request('/auth/resend-reset-otp', { method: 'POST', body: payload, skipAuth: true }),
      resetPassword: (payload) =>
        request('/auth/reset-password', { method: 'POST', body: payload, skipAuth: true }),
      me: () => request('/auth/me')
    },
    boards: {
      list: () => request('/boards'),
      create: (payload) => request('/boards', { method: 'POST', body: payload }),
      get: (boardId) => request(`/boards/${boardId}`),
      update: (boardId, payload) => request(`/boards/${boardId}`, { method: 'PUT', body: payload }),
      remove: (boardId) => request(`/boards/${boardId}`, { method: 'DELETE' }),
      addMember: (boardId, email) =>
        request(`/boards/${boardId}/members`, { method: 'POST', body: { email } }),
      removeMember: (boardId, userId) =>
        request(`/boards/${boardId}/members/${userId}`, { method: 'DELETE' }),
      searchTasks: (boardId, params = {}) => {
        const qs = new URLSearchParams();
        if (params.q) qs.set('q', params.q);
        if (params.priority) qs.set('priority', params.priority);
        if (params.assignee) qs.set('assignee', params.assignee);
        const queryStr = qs.toString();
        return request(`/boards/${boardId}/tasks${queryStr ? `?${queryStr}` : ''}`);
      }
    },
    columns: {
      create: (boardId, name) =>
        request(`/boards/${boardId}/columns`, { method: 'POST', body: { name } }),
      update: (columnId, payload) =>
        request(`/columns/${columnId}`, { method: 'PUT', body: payload }),
      remove: (columnId) => request(`/columns/${columnId}`, { method: 'DELETE' })
    },
    tasks: {
      create: (columnId, payload) =>
        request(`/columns/${columnId}/tasks`, { method: 'POST', body: payload }),
      get: (taskId) => request(`/tasks/${taskId}`),
      update: (taskId, payload) => request(`/tasks/${taskId}`, { method: 'PUT', body: payload }),
      move: (taskId, columnId, position) =>
        request(`/tasks/${taskId}/move`, { method: 'PATCH', body: { columnId, position } }),
      remove: (taskId) => request(`/tasks/${taskId}`, { method: 'DELETE' })
    },
    comments: {
      create: (taskId, content) =>
        request(`/tasks/${taskId}/comments`, { method: 'POST', body: { content } }),
      remove: (commentId) => request(`/comments/${commentId}`, { method: 'DELETE' })
    }
  };
})();

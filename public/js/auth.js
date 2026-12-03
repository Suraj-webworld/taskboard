/**
 * Login & Registration page logic.
 */
(function () {
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // Redirect already authenticated users to dashboard
  if (api.getToken()) {
    api.auth
      .me()
      .then(() => window.location.replace('/dashboard.html'))
      .catch(() => api.clearSession());
  }

  // Password visibility toggles
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.getAttribute('data-toggle-password'));
      if (!input) return;
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
      btn.title = isPassword ? 'Hide password' : 'Show password';
    });
  });

  function showGlobalError(message) {
    const box = document.getElementById('auth-error');
    if (!box) return;
    if (!message) {
      box.hidden = true;
      box.textContent = '';
    } else {
      box.hidden = false;
      box.textContent = message;
    }
  }

  function setFieldError(fieldId, errorId, message) {
    const input = document.getElementById(fieldId);
    const errEl = document.getElementById(errorId);
    if (input) {
      input.classList.toggle('is-invalid', Boolean(message));
    }
    if (errEl) {
      errEl.textContent = message || '';
    }
  }

  // Login Form
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    document.querySelectorAll('.demo-fill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('email').value = btn.getAttribute('data-email');
        document.getElementById('password').value = 'Password123!';
        setFieldError('email', 'email-error', '');
        setFieldError('password', 'password-error', '');
        showGlobalError('');
      });
    });

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      showGlobalError('');

      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;

      let valid = true;
      if (!EMAIL_REGEX.test(email)) {
        setFieldError('email', 'email-error', 'Enter a valid email address.');
        valid = false;
      } else {
        setFieldError('email', 'email-error', '');
      }

      if (!password) {
        setFieldError('password', 'password-error', 'Password is required.');
        valid = false;
      } else {
        setFieldError('password', 'password-error', '');
      }

      if (!valid) return;

      const submitBtn = document.getElementById('login-submit');
      utils.setButtonLoading(submitBtn, true, 'Signing in...');

      try {
        const data = await api.auth.login({ email, password });
        api.setSession(data.token, data.user);
        window.location.replace('/dashboard.html');
      } catch (err) {
        showGlobalError(err.message);
        utils.setButtonLoading(submitBtn, false);
      }
    });
  }

  // Registration Form
  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      showGlobalError('');

      const name = document.getElementById('name').value.trim();
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;
      const confirmPassword = document.getElementById('confirm-password').value;

      let valid = true;
      if (name.length < 2) {
        setFieldError('name', 'name-error', 'Full name must be at least 2 characters.');
        valid = false;
      } else {
        setFieldError('name', 'name-error', '');
      }

      if (!EMAIL_REGEX.test(email)) {
        setFieldError('email', 'email-error', 'Enter a valid email address.');
        valid = false;
      } else {
        setFieldError('email', 'email-error', '');
      }

      if (password.length < 6) {
        setFieldError('password', 'password-error', 'Password must be at least 6 characters.');
        valid = false;
      } else {
        setFieldError('password', 'password-error', '');
      }

      if (confirmPassword !== password || !confirmPassword) {
        setFieldError('confirm-password', 'confirm-password-error', 'Passwords do not match.');
        valid = false;
      } else {
        setFieldError('confirm-password', 'confirm-password-error', '');
      }

      if (!valid) return;

      const submitBtn = document.getElementById('register-submit');
      utils.setButtonLoading(submitBtn, true, 'Creating account...');

      try {
        const data = await api.auth.register({ name, email, password });
        api.setSession(data.token, data.user);
        window.location.replace('/dashboard.html');
      } catch (err) {
        showGlobalError(err.message);
        utils.setButtonLoading(submitBtn, false);
      }
    });
  }
})();

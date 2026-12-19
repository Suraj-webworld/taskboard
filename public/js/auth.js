/**
 * Login & Registration page logic with email verification redirect support.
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

  function showGlobalError(message, verificationInfo = null) {
    const box = document.getElementById('auth-error');
    if (!box) return;
    if (!message) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }

    box.hidden = false;
    if (verificationInfo) {
      box.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:0.55rem;">
          <span>${utils.escapeHtml(message)}</span>
          <div>
            <button type="button" id="go-verify-btn" class="btn btn-secondary btn-sm">
              Verify Email Now →
            </button>
          </div>
        </div>
      `;
      const goBtn = document.getElementById('go-verify-btn');
      if (goBtn) {
        goBtn.addEventListener('click', () => {
          api.setPendingVerification({
            email: verificationInfo.email,
            maskedEmail: verificationInfo.maskedEmail,
            verificationToken: verificationInfo.verificationToken || '',
            autoPromptResend: true
          });
          window.location.href = `/verify-email.html?email=${encodeURIComponent(
            verificationInfo.email
          )}`;
        });
      }
    } else {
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
    // Show verified banner if redirected after OTP confirmation
    const urlParams = new URLSearchParams(window.location.search);
    const verifiedBox = document.getElementById('auth-success');
    if (verifiedBox && urlParams.get('reset') === 'success') {
      verifiedBox.hidden = false;
      verifiedBox.textContent = 'Password reset successfully. Please log in with your new password.';
    } else if (verifiedBox && urlParams.get('verified') === '1') {
      verifiedBox.hidden = false;
      verifiedBox.textContent = 'Email verified successfully! You can now sign in to your account.';
      const prefillEmail = urlParams.get('email');
      if (prefillEmail) {
        document.getElementById('email').value = prefillEmail;
      }
    }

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
        if (err.code === 'EMAIL_VERIFICATION_REQUIRED' && err.details) {
          showGlobalError(err.message, err.details);
        } else {
          showGlobalError(err.message);
        }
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
      utils.setButtonLoading(submitBtn, true, 'Creating account & sending OTP...');

      try {
        const data = await api.auth.register({ name, email, password });
        api.setPendingVerification({
          email: data.email,
          maskedEmail: data.maskedEmail,
          verificationToken: data.verificationToken,
          cooldownUntil: Date.now() + (data.resendCooldownSeconds || 60) * 1000
        });
        window.location.replace(`/verify-email.html?email=${encodeURIComponent(data.email)}`);
      } catch (err) {
        showGlobalError(err.message);
        utils.setButtonLoading(submitBtn, false);
      }
    });
  }
})();

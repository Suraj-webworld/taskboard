(function () {
  const pending = api.getPendingPasswordReset();
  const form = document.getElementById('reset-password-form');
  const errorAlert = document.getElementById('password-reset-error');
  const successState = document.getElementById('password-reset-success');
  const submitButton = document.getElementById('reset-password-submit');
  const passwordInput = document.getElementById('new-password');
  const confirmInput = document.getElementById('confirm-password');
  const confirmError = document.getElementById('confirm-password-error');
  const meter = document.getElementById('strength-meter');
  const strengthLabel = document.getElementById('strength-label');
  const requirementElements = {
    length: document.getElementById('require-length'),
    upper: document.getElementById('require-upper'),
    lower: document.getElementById('require-lower'),
    number: document.getElementById('require-number'),
    special: document.getElementById('require-special')
  };

  document.querySelectorAll('[data-toggle-password]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.getElementById(button.dataset.togglePassword);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      button.title = show ? 'Hide password' : 'Show password';
    });
  });

  if (!pending?.resetToken || !pending.resetTokenExpiresAt || Date.now() >= pending.resetTokenExpiresAt) {
    errorAlert.textContent = 'Your password reset session is invalid or has expired. Request a new reset code.';
    errorAlert.hidden = false;
    form.hidden = true;
    return;
  }

  function getRequirements(value) {
    return {
      length: value.length >= 8 && value.length <= 128,
      upper: /[A-Z]/.test(value),
      lower: /[a-z]/.test(value),
      number: /\d/.test(value),
      special: /[^A-Za-z0-9]/.test(value)
    };
  }

  function updateStrength() {
    const checks = getRequirements(passwordInput.value);
    let score = Object.values(checks).filter(Boolean).length;
    if (passwordInput.value.length >= 12 && score === 5) score = 5;
    Object.keys(checks).forEach((key) => {
      requirementElements[key].classList.toggle('requirement-met', checks[key]);
    });
    meter.style.width = `${score * 20}%`;
    meter.dataset.strength = String(score);
    const labels = ['Password strength', 'Very weak', 'Weak', 'Fair', 'Good', 'Strong'];
    strengthLabel.textContent = labels[score];
    return score === 5;
  }

  passwordInput.addEventListener('input', () => {
    updateStrength();
    passwordInput.classList.remove('is-invalid');
    if (confirmInput.value) confirmError.textContent = confirmInput.value === passwordInput.value ? '' : 'Passwords do not match.';
  });
  confirmInput.addEventListener('input', () => {
    const mismatch = confirmInput.value !== passwordInput.value;
    confirmError.textContent = mismatch ? 'Passwords do not match.' : '';
    confirmInput.classList.toggle('is-invalid', mismatch);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorAlert.hidden = true;
    const password = passwordInput.value;
    const confirmed = confirmInput.value;
    if (!updateStrength()) {
      passwordInput.classList.add('is-invalid');
      errorAlert.textContent =
        'Password must be 8-128 characters and include uppercase, lowercase, a number, and a special character.';
      errorAlert.hidden = false;
      return;
    }
    if (!confirmed || confirmed !== password) {
      confirmInput.classList.add('is-invalid');
      confirmError.textContent = 'Passwords do not match.';
      return;
    }

    utils.setButtonLoading(submitButton, true, 'Resetting password...');
    try {
      await api.auth.resetPassword({ resetToken: pending.resetToken, password });
      api.clearPendingPasswordReset();
      form.hidden = true;
      successState.hidden = false;
      utils.showToast('Password reset successfully.', 'success');
      window.setTimeout(() => {
        window.location.replace('/login.html?reset=success');
      }, 3500);
    } catch (error) {
      errorAlert.textContent = error.message;
      errorAlert.hidden = false;
      if (error.code === 'RESET_TOKEN_INVALID') {
        form.hidden = true;
        api.clearPendingPasswordReset();
      }
      utils.setButtonLoading(submitButton, false);
    }
  });

  updateStrength();
})();

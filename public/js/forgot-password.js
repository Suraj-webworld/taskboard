(function () {
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const form = document.getElementById('forgot-form');
  const emailInput = document.getElementById('recovery-email');
  const emailError = document.getElementById('recovery-email-error');
  const errorAlert = document.getElementById('forgot-alert-error');
  const successAlert = document.getElementById('forgot-alert-success');
  const submitButton = document.getElementById('forgot-submit');

  function maskEmail(email) {
    const [local, domain] = email.split('@');
    const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
    return `${visible}***@${domain}`;
  }

  function showError(message) {
    errorAlert.textContent = message || '';
    errorAlert.hidden = !message;
    successAlert.hidden = true;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('');
    const email = emailInput.value.trim().toLowerCase();
    if (!EMAIL_REGEX.test(email) || email.length > 120) {
      emailInput.classList.add('is-invalid');
      emailError.textContent = 'Enter a valid email address.';
      emailInput.focus();
      return;
    }

    emailInput.classList.remove('is-invalid');
    emailError.textContent = '';
    utils.setButtonLoading(submitButton, true, 'Sending reset code...');
    try {
      await api.auth.forgotPassword({ email });
      api.setPendingPasswordReset({
        email,
        maskedEmail: maskEmail(email),
        cooldownUntil: Date.now() + 60 * 1000
      });
      successAlert.textContent =
        "If an eligible account exists for that email, a password reset code will be sent. Check your inbox.";
      successAlert.hidden = false;
      window.location.assign('/verify-reset-otp.html');
    } catch (error) {
      showError(error.message);
      utils.setButtonLoading(submitButton, false);
    }
  });
})();

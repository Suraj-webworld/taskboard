(function () {
  const pending = api.getPendingPasswordReset();
  if (!pending || typeof pending.email !== 'string') {
    window.location.replace('/forgot-password.html');
    return;
  }

  const digits = [...document.querySelectorAll('.otp-digit')];
  const form = document.getElementById('reset-verify-form');
  const submitButton = document.getElementById('reset-verify-submit');
  const resendButton = document.getElementById('reset-resend-btn');
  const errorAlert = document.getElementById('reset-verify-error');
  const successAlert = document.getElementById('reset-verify-success');
  const codeError = document.getElementById('reset-code-error');
  const countdownLabel = document.getElementById('reset-resend-countdown');
  let countdownTimer = null;

  document.getElementById('reset-masked-email').textContent = pending.maskedEmail || '';

  function showAlert(type, message) {
    errorAlert.hidden = type !== 'error';
    successAlert.hidden = type !== 'success';
    if (type === 'error') errorAlert.textContent = message || '';
    if (type === 'success') successAlert.textContent = message || '';
  }

  function clearDigits() {
    digits.forEach((input) => {
      input.value = '';
      input.classList.remove('has-value', 'is-invalid');
    });
    digits[0].focus();
  }

  function setDigits(value, startAt = 0) {
    const chars = value.replace(/\D/g, '').slice(0, digits.length - startAt);
    chars.split('').forEach((char, offset) => {
      if (digits[startAt + offset]) digits[startAt + offset].value = char;
    });
    digits.forEach((input) => input.classList.toggle('has-value', Boolean(input.value)));
    const next = Math.min(startAt + chars.length, digits.length - 1);
    digits[next].focus();
  }

  function currentCode() {
    return digits.map((input) => input.value).join('');
  }

  function startCountdown(seconds) {
    if (countdownTimer) clearInterval(countdownTimer);
    let remaining = Math.max(0, Math.ceil(seconds));
    const tick = () => {
      if (remaining > 0) {
        resendButton.disabled = true;
        countdownLabel.textContent = `Resend available in ${remaining}s`;
        remaining -= 1;
      } else {
        if (countdownTimer) clearInterval(countdownTimer);
        countdownTimer = null;
        resendButton.disabled = false;
        countdownLabel.textContent = 'Did not receive a code?';
      }
    };
    tick();
    if (resendButton.disabled) countdownTimer = setInterval(tick, 1000);
  }

  digits.forEach((input, index) => {
    input.addEventListener('input', () => {
      showAlert(null, '');
      codeError.textContent = '';
      digits.forEach((item) => item.classList.remove('is-invalid'));
      const clean = input.value.replace(/\D/g, '');
      if (clean.length > 1) {
        setDigits(clean, index);
        return;
      }
      input.value = clean;
      input.classList.toggle('has-value', Boolean(clean));
      if (clean && index < digits.length - 1) digits[index + 1].focus();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Backspace' && !input.value && index > 0) digits[index - 1].focus();
      if (event.key === 'ArrowLeft' && index > 0) digits[index - 1].focus();
      if (event.key === 'ArrowRight' && index < digits.length - 1) digits[index + 1].focus();
    });
    input.addEventListener('paste', (event) => {
      event.preventDefault();
      const pasted = (event.clipboardData || window.clipboardData).getData('text');
      setDigits(pasted, 0);
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showAlert(null, '');
    const otp = currentCode();
    if (!/^\d{6}$/.test(otp)) {
      codeError.textContent = 'Enter all 6 digits of your reset code.';
      digits.forEach((input) => {
        if (!input.value) input.classList.add('is-invalid');
      });
      return;
    }

    utils.setButtonLoading(submitButton, true, 'Verifying code...');
    try {
      const result = await api.auth.verifyResetOtp({ email: pending.email, otp });
      api.setPendingPasswordReset({
        ...pending,
        resetToken: result.resetToken,
        resetTokenExpiresAt: Date.now() + result.expiresInSeconds * 1000
      });
      window.location.replace('/reset-password.html');
    } catch (error) {
      showAlert('error', error.message);
      digits.forEach((input) => input.classList.add('is-invalid'));
      if (error.code === 'OTP_EXPIRED' || error.code === 'OTP_MAX_ATTEMPTS') {
        clearDigits();
        startCountdown(0);
      }
    } finally {
      utils.setButtonLoading(submitButton, false);
    }
  });

  resendButton.addEventListener('click', async () => {
    showAlert(null, '');
    let cooldownSeconds = 0;
    utils.setButtonLoading(resendButton, true, 'Sending...');
    try {
      await api.auth.resendResetOtp({ email: pending.email });
      clearDigits();
      showAlert(
        'success',
        'If an eligible account exists, a new reset code has been sent. Any earlier code is no longer valid.'
      );
      utils.showToast('If eligible, a new reset code is on its way.', 'success');
      cooldownSeconds = 60;
    } catch (error) {
      showAlert('error', error.message);
      const retryAfter = error.details?.retryAfterSeconds;
      if (retryAfter) cooldownSeconds = retryAfter;
    } finally {
      utils.setButtonLoading(resendButton, false);
      if (cooldownSeconds) startCountdown(cooldownSeconds);
    }
  });

  const cooldownSeconds = Math.ceil(((pending.cooldownUntil || 0) - Date.now()) / 1000);
  startCountdown(Math.max(0, cooldownSeconds));
})();

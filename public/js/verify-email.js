/**
 * OTP Email Verification page controller.
 */
(function () {
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const params = new URLSearchParams(window.location.search);
  const pending = api.getPendingVerification() || {};

  let currentEmail = (pending.email || params.get('email') || '').trim().toLowerCase();
  let maskedEmail = pending.maskedEmail || maskClientEmail(currentEmail);
  let verificationToken = pending.verificationToken || '';
  let countdownTimer = null;

  const els = {
    maskedEmailText: document.getElementById('masked-email-display'),
    otpDigits: [...document.querySelectorAll('.otp-digit')],
    otpHidden: document.getElementById('otp-value'),
    otpError: document.getElementById('otp-error'),
    verifyForm: document.getElementById('verify-form'),
    verifySubmit: document.getElementById('verify-submit'),
    resendBtn: document.getElementById('resend-otp-btn'),
    resendStatus: document.getElementById('resend-countdown-text'),
    alertError: document.getElementById('verify-alert-error'),
    alertSuccess: document.getElementById('verify-alert-success'),
    verifyFormWrap: document.getElementById('verify-form-wrap'),
    successActions: document.getElementById('verify-success-actions'),
    continueLoginBtn: document.getElementById('continue-login-btn'),
    missingEmailBox: document.getElementById('missing-email-box'),
    manualEmailForm: document.getElementById('manual-email-form'),
    manualEmailInput: document.getElementById('manual-email-input'),
    changeEmailToggle: document.getElementById('toggle-change-email-btn'),
    changeEmailPanel: document.getElementById('change-email-panel'),
    changeEmailForm: document.getElementById('change-email-form'),
    changeEmailInput: document.getElementById('change-email-input'),
    changeEmailError: document.getElementById('change-email-error'),
    changeEmailSubmit: document.getElementById('change-email-submit'),
    changeEmailCancel: document.getElementById('change-email-cancel')
  };

  function maskClientEmail(email) {
    if (!email || !email.includes('@')) return '';
    const [local, domain] = email.split('@');
    if (local.length <= 1) return `*@${domain}`;
    if (local.length === 2) return `${local[0]}*@${domain}`;
    return `${local.slice(0, 2)}***${local.length > 4 ? local.slice(-1) : ''}@${domain}`;
  }

  function showAlert(type, message) {
    els.alertError.hidden = true;
    els.alertSuccess.hidden = true;
    if (!message) return;
    if (type === 'error') {
      els.alertError.textContent = message;
      els.alertError.hidden = false;
    } else {
      els.alertSuccess.textContent = message;
      els.alertSuccess.hidden = false;
    }
  }

  function syncOtpValue() {
    const code = els.otpDigits.map((input) => input.value.replace(/\D/g, '')).join('');
    els.otpHidden.value = code;
    els.otpDigits.forEach((input) => {
      input.classList.toggle('has-value', Boolean(input.value));
    });
    return code;
  }

  function clearOtpInputs() {
    els.otpDigits.forEach((input) => {
      input.value = '';
      input.classList.remove('has-value', 'is-invalid');
    });
    els.otpHidden.value = '';
    if (els.otpDigits[0]) els.otpDigits[0].focus();
  }

  function startCountdown(seconds) {
    if (countdownTimer) clearInterval(countdownTimer);
    let remaining = Math.max(0, Math.floor(seconds));

    const updateUi = () => {
      if (remaining > 0) {
        els.resendBtn.disabled = true;
        els.resendStatus.textContent = `You can request a new code in ${remaining}s`;
        remaining -= 1;
      } else {
        clearInterval(countdownTimer);
        countdownTimer = null;
        els.resendBtn.disabled = false;
        els.resendStatus.textContent = 'Did not receive the code?';
      }
    };

    updateUi();
    if (remaining > 0) {
      countdownTimer = setInterval(updateUi, 1000);
    }
  }

  function renderActiveEmailState() {
    if (!currentEmail) {
      els.verifyFormWrap.hidden = true;
      els.missingEmailBox.hidden = false;
      return;
    }

    els.missingEmailBox.hidden = true;
    els.verifyFormWrap.hidden = false;
    els.maskedEmailText.textContent = maskedEmail || maskClientEmail(currentEmail);

    // Show "Change email" only when user holds a scoped verification token
    if (els.changeEmailToggle) {
      els.changeEmailToggle.hidden = !verificationToken;
    }

    if (pending.cooldownUntil && pending.cooldownUntil > Date.now()) {
      const secs = Math.ceil((pending.cooldownUntil - Date.now()) / 1000);
      startCountdown(secs);
    } else if (!pending.autoPromptResend) {
      startCountdown(60);
    } else {
      startCountdown(0);
    }
  }

  // Segmented 6-digit OTP input behavior (supports single-digit, paste, and OS autofill)
  els.otpDigits.forEach((input, idx) => {
    input.addEventListener('input', (e) => {
      const digits = e.target.value.replace(/\D/g, '');
      els.otpError.textContent = '';
      els.otpDigits.forEach((el) => el.classList.remove('is-invalid'));

      if (digits.length > 1) {
        digits
          .slice(0, els.otpDigits.length - idx)
          .split('')
          .forEach((ch, offset) => {
            if (els.otpDigits[idx + offset]) {
              els.otpDigits[idx + offset].value = ch;
            }
          });
        syncOtpValue();
        const targetIdx = Math.min(idx + digits.length, els.otpDigits.length - 1);
        els.otpDigits[targetIdx].focus();
        return;
      }

      e.target.value = digits;
      syncOtpValue();

      if (digits && idx < els.otpDigits.length - 1) {
        els.otpDigits[idx + 1].focus();
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !input.value && idx > 0) {
        els.otpDigits[idx - 1].value = '';
        syncOtpValue();
        els.otpDigits[idx - 1].focus();
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        els.otpDigits[idx - 1].focus();
      } else if (e.key === 'ArrowRight' && idx < els.otpDigits.length - 1) {
        els.otpDigits[idx + 1].focus();
      }
    });

    input.addEventListener('paste', (e) => {
      e.preventDefault();
      const pasted = (e.clipboardData || window.clipboardData)
        .getData('text')
        .replace(/\D/g, '')
        .slice(0, 6);
      if (!pasted) return;
      pasted.split('').forEach((ch, offset) => {
        if (els.otpDigits[offset]) {
          els.otpDigits[offset].value = ch;
        }
      });
      syncOtpValue();
      const nextIdx = Math.min(pasted.length, els.otpDigits.length - 1);
      els.otpDigits[nextIdx].focus();
    });
  });

  // Verify OTP Submission
  els.verifyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert(null, '');
    const otp = syncOtpValue();

    if (!/^\d{6}$/.test(otp)) {
      els.otpError.textContent = 'Please enter all 6 digits of your verification code.';
      els.otpDigits.forEach((el) => {
        if (!el.value) el.classList.add('is-invalid');
      });
      return;
    }

    els.otpError.textContent = '';
    utils.setButtonLoading(els.verifySubmit, true, 'Verifying...');

    try {
      await api.auth.verifyEmail({ email: currentEmail, otp });
      api.clearPendingVerification();
      if (countdownTimer) clearInterval(countdownTimer);

      els.verifyFormWrap.hidden = true;
      els.changeEmailPanel.hidden = true;
      showAlert(
        'success',
        'Your email has been verified! Your TaskBoard account is now active.'
      );
      els.successActions.hidden = false;
      els.continueLoginBtn.href = `/login.html?verified=1&email=${encodeURIComponent(currentEmail)}`;
      utils.showToast('Email verified successfully!', 'success');
    } catch (err) {
      showAlert('error', err.message);
      els.otpDigits.forEach((el) => el.classList.add('is-invalid'));
      if (err.code === 'OTP_EXPIRED' || err.code === 'OTP_MAX_ATTEMPTS') {
        clearOtpInputs();
        startCountdown(0);
      }
    } finally {
      utils.setButtonLoading(els.verifySubmit, false);
    }
  });

  // Resend OTP
  els.resendBtn.addEventListener('click', async () => {
    if (!currentEmail) return;
    showAlert(null, '');
    utils.setButtonLoading(els.resendBtn, true, 'Sending...');

    try {
      const data = await api.auth.resendVerification({ email: currentEmail });
      maskedEmail = data.maskedEmail || maskedEmail;
      els.maskedEmailText.textContent = maskedEmail;
      api.setPendingVerification({
        email: currentEmail,
        maskedEmail,
        verificationToken,
        cooldownUntil: Date.now() + (data.resendCooldownSeconds || 60) * 1000
      });
      clearOtpInputs();
      showAlert('success', 'A new 6-digit verification code has been sent to your email.');
      utils.showToast('Verification code resent.', 'success');
      startCountdown(data.resendCooldownSeconds || 60);
    } catch (err) {
      showAlert('error', err.message);
      if (err.details?.retryAfterSeconds) {
        startCountdown(err.details.retryAfterSeconds);
      }
    } finally {
      utils.setButtonLoading(els.resendBtn, false);
    }
  });

  // Manual email fallback if user landed on verify-email.html directly
  if (els.manualEmailForm) {
    els.manualEmailForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const entered = els.manualEmailInput.value.trim().toLowerCase();
      if (!EMAIL_REGEX.test(entered)) {
        showAlert('error', 'Please enter a valid email address.');
        return;
      }
      currentEmail = entered;
      maskedEmail = maskClientEmail(entered);
      api.setPendingVerification({ email: currentEmail, maskedEmail, autoPromptResend: true });
      renderActiveEmailState();
    });
  }

  // Safe Change Email option (only available with scoped verificationToken)
  if (els.changeEmailToggle) {
    els.changeEmailToggle.addEventListener('click', () => {
      els.changeEmailPanel.hidden = !els.changeEmailPanel.hidden;
      els.changeEmailError.textContent = '';
      if (!els.changeEmailPanel.hidden) {
        els.changeEmailInput.value = '';
        els.changeEmailInput.focus();
      }
    });
  }

  if (els.changeEmailCancel) {
    els.changeEmailCancel.addEventListener('click', () => {
      els.changeEmailPanel.hidden = true;
      els.changeEmailError.textContent = '';
    });
  }

  if (els.changeEmailForm) {
    els.changeEmailForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newEmail = els.changeEmailInput.value.trim().toLowerCase();
      if (!EMAIL_REGEX.test(newEmail)) {
        els.changeEmailError.textContent = 'Please enter a valid email address.';
        return;
      }
      els.changeEmailError.textContent = '';
      showAlert(null, '');
      utils.setButtonLoading(els.changeEmailSubmit, true, 'Updating...');

      try {
        const data = await api.auth.changeVerificationEmail({ newEmail, verificationToken });
        currentEmail = data.email;
        maskedEmail = data.maskedEmail;
        verificationToken = data.verificationToken;
        api.setPendingVerification({
          email: currentEmail,
          maskedEmail,
          verificationToken,
          cooldownUntil: Date.now() + (data.resendCooldownSeconds || 60) * 1000
        });
        els.maskedEmailText.textContent = maskedEmail;
        els.changeEmailPanel.hidden = true;
        clearOtpInputs();
        showAlert('success', 'Email updated! A new 6-digit verification code was sent.');
        utils.showToast('Email updated and OTP sent.', 'success');
        startCountdown(data.resendCooldownSeconds || 60);
      } catch (err) {
        els.changeEmailError.textContent = err.message;
      } finally {
        utils.setButtonLoading(els.changeEmailSubmit, false);
      }
    });
  }

  renderActiveEmailState();
})();

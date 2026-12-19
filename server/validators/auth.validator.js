const { AppError } = require('../utils/errors');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_REGEX = /^\d{6}$/;

function validateRegister(body) {
  const errors = [];
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 80) {
    errors.push('Full name must be between 2 and 80 characters.');
  }
  if (!EMAIL_REGEX.test(email) || email.length > 120) {
    errors.push('Please provide a valid email address.');
  }
  if (password.length < 6 || password.length > 128) {
    errors.push('Password must be between 6 and 128 characters.');
  }

  if (errors.length > 0) {
    throw new AppError(400, errors[0], errors);
  }

  return { name, email, password };
}

function validateLogin(body) {
  const errors = [];
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!EMAIL_REGEX.test(email)) {
    errors.push('Please provide a valid email address.');
  }
  if (!password) {
    errors.push('Password is required.');
  }

  if (errors.length > 0) {
    throw new AppError(400, errors[0], errors);
  }

  return { email, password };
}

function validateVerifyEmail(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const otp = typeof body?.otp === 'string' ? body.otp.trim() : '';

  if (!EMAIL_REGEX.test(email)) {
    throw new AppError(400, 'Please provide a valid email address.');
  }
  if (!OTP_REGEX.test(otp)) {
    throw new AppError(400, 'Please enter a valid 6-digit numeric verification code.');
  }

  return { email, otp };
}

function validateResendVerification(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError(400, 'Please provide a valid email address.');
  }
  return { email };
}

function validateChangeVerificationEmail(body) {
  const newEmail = typeof body?.newEmail === 'string' ? body.newEmail.trim().toLowerCase() : '';
  if (!EMAIL_REGEX.test(newEmail) || newEmail.length > 120) {
    throw new AppError(400, 'Please provide a valid new email address.');
  }
  return { newEmail };
}

function validateForgotPassword(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_REGEX.test(email) || email.length > 120) {
    throw new AppError(400, 'Please provide a valid email address.');
  }
  return { email };
}

function validateVerifyResetOtp(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const otp = typeof body?.otp === 'string' ? body.otp.trim() : '';
  if (!EMAIL_REGEX.test(email) || email.length > 120) {
    throw new AppError(400, 'Please provide a valid email address.');
  }
  if (!OTP_REGEX.test(otp)) {
    throw new AppError(400, 'Please enter a valid 6-digit numeric reset code.');
  }
  return { email, otp };
}

function validateResetPassword(body) {
  const resetToken = typeof body?.resetToken === 'string' ? body.resetToken.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!/^[a-f0-9]{64}$/i.test(resetToken)) {
    throw new AppError(400, 'A valid password reset authorization token is required.');
  }
  if (
    password.length < 8 ||
    password.length > 128 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    throw new AppError(
      400,
      'Password must be 8-128 characters and include uppercase, lowercase, a number, and a special character.'
    );
  }
  return { resetToken, password };
}

module.exports = {
  validateRegister,
  validateLogin,
  validateVerifyEmail,
  validateResendVerification,
  validateChangeVerificationEmail,
  validateForgotPassword,
  validateVerifyResetOtp,
  validateResetPassword,
  EMAIL_REGEX
};

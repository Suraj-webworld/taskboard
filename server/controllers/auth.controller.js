const authService = require('../services/auth.service');
const {
  validateRegister,
  validateLogin,
  validateVerifyEmail,
  validateResendVerification,
  validateChangeVerificationEmail,
  validateForgotPassword,
  validateVerifyResetOtp,
  validateResetPassword
} = require('../validators/auth.validator');
const { sendSuccess } = require('../utils/response');
const passwordResetService = require('../services/password-reset.service');

async function register(req, res, next) {
  try {
    const input = validateRegister(req.body);
    const data = await authService.registerUser(input);
    return sendSuccess(
      res,
      201,
      data,
      'Account created. Please check your email for the 6-digit verification code.'
    );
  } catch (err) {
    return next(err);
  }
}

async function verifyEmail(req, res, next) {
  try {
    const input = validateVerifyEmail(req.body);
    const data = await authService.verifyEmail(input);
    return sendSuccess(res, 200, data, 'Email verified successfully. You can now sign in.');
  } catch (err) {
    return next(err);
  }
}

async function resendVerification(req, res, next) {
  try {
    const input = validateResendVerification(req.body);
    const data = await authService.resendVerification(input);
    return sendSuccess(res, 200, data, 'A new verification code has been sent to your email.');
  } catch (err) {
    return next(err);
  }
}

async function changeVerificationEmail(req, res, next) {
  try {
    const input = validateChangeVerificationEmail(req.body);
    const authHeader = req.headers.authorization || '';
    const tokenFromHeader = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verificationToken = tokenFromHeader || req.body?.verificationToken || '';

    const data = await authService.changeVerificationEmail({
      verificationToken,
      newEmail: input.newEmail
    });
    return sendSuccess(
      res,
      200,
      data,
      'Email updated. A new verification code has been sent to your new address.'
    );
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const input = validateLogin(req.body);
    const data = await authService.loginUser(input);
    return sendSuccess(res, 200, data, 'Login successful.');
  } catch (err) {
    return next(err);
  }
}

function getMe(req, res) {
  return sendSuccess(res, 200, { user: req.user });
}

async function forgotPassword(req, res, next) {
  try {
    const input = validateForgotPassword(req.body);
    const data = await passwordResetService.requestPasswordReset(input);
    return sendSuccess(res, 200, data, data.message);
  } catch (err) {
    return next(err);
  }
}

async function verifyResetOtp(req, res, next) {
  try {
    const input = validateVerifyResetOtp(req.body);
    const data = await passwordResetService.verifyPasswordResetOtp(input);
    return sendSuccess(res, 200, data, 'Code verified. You can now choose a new password.');
  } catch (err) {
    return next(err);
  }
}

async function resendResetOtp(req, res, next) {
  try {
    const input = validateForgotPassword(req.body);
    const data = await passwordResetService.requestPasswordReset(input);
    return sendSuccess(res, 200, data, data.message);
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const input = validateResetPassword(req.body);
    const data = await passwordResetService.resetPassword(input);
    return sendSuccess(res, 200, data, 'Password reset successfully. Please log in with your new password.');
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  verifyEmail,
  resendVerification,
  changeVerificationEmail,
  login,
  getMe,
  forgotPassword,
  verifyResetOtp,
  resendResetOtp,
  resetPassword
};

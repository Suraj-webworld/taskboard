const express = require('express');
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { createRateLimiter } = require('../middleware/rateLimit.middleware');

const router = express.Router();

const verifyEmailLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `verify:${req.ip}:${email}`;
  },
  message: 'Too many verification attempts. Please wait before trying again.'
});

const resendLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 8,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `resend:${req.ip}:${email}`;
  },
  message: 'Too many verification code requests. Please try again later.'
});

const forgotPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  message: 'Too many password recovery requests. Please try again later.'
});

const verifyResetOtpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  message: 'Too many password reset attempts. Please try again later.'
});

const resendResetOtpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 8,
  message: 'Too many password reset code requests. Please try again later.'
});

const resetPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  message: 'Too many password reset attempts. Please try again later.'
});

router.post('/register', authController.register);
router.post('/verify-email', verifyEmailLimiter, authController.verifyEmail);
router.post('/resend-verification', resendLimiter, authController.resendVerification);
router.post('/change-verification-email', resendLimiter, authController.changeVerificationEmail);
router.post('/forgot-password', forgotPasswordLimiter, authController.forgotPassword);
router.post('/verify-reset-otp', verifyResetOtpLimiter, authController.verifyResetOtp);
router.post('/resend-reset-otp', resendResetOtpLimiter, authController.resendResetOtp);
router.post('/reset-password', resetPasswordLimiter, authController.resetPassword);
router.post('/login', authController.login);
router.get('/me', authenticate, authController.getMe);

module.exports = router;

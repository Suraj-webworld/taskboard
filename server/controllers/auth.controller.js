const authService = require('../services/auth.service');
const { validateRegister, validateLogin } = require('../validators/auth.validator');
const { sendSuccess } = require('../utils/response');

async function register(req, res, next) {
  try {
    const input = validateRegister(req.body);
    const data = await authService.registerUser(input);
    return sendSuccess(res, 201, data, 'Registration successful.');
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

module.exports = {
  register,
  login,
  getMe
};

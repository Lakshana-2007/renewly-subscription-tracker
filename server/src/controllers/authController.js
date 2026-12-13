const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { HttpError, asyncHandler } = require('../middleware/errorHandler');
const {
  AUTH_COOKIE,
  clearSessionCookie,
  publicUser,
  revokeSessionToken,
  setSessionCookie,
} = require('../middleware/auth');

const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;
const PASSWORD_MAX_BYTES = 72;
const PASSWORD_ROUNDS = 12;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUMMY_PASSWORD_HASH = bcrypt.hash(
  crypto.randomBytes(32).toString('hex'),
  PASSWORD_ROUNDS
);

function requireBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Validation failed', { body: 'A JSON object is required' });
  }
}

function registrationFields(body) {
  requireBody(body);
  const details = {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!name || name.length > 80) details.name = 'Enter a name of 1 to 80 characters';
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) details.email = 'Enter a valid email address';
  if (
    password.length < PASSWORD_MIN_LENGTH
    || password.length > PASSWORD_MAX_LENGTH
    || Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES
  ) {
    details.password = `Password must be ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters and at most ${PASSWORD_MAX_BYTES} UTF-8 bytes`;
  }
  if (Object.keys(details).length) throw new HttpError(400, 'Validation failed', details);
  return { name, email, password };
}

function loginFields(body) {
  requireBody(body);
  const details = {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) details.email = 'Enter a valid email address';
  if (
    !password
    || password.length > PASSWORD_MAX_LENGTH
    || Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES
  ) details.password = 'Enter a valid password';
  if (Object.keys(details).length) throw new HttpError(400, 'Validation failed', details);
  return { email, password };
}

function createAuthController(config) {
  return {
    register: asyncHandler(async (req, res) => {
      const { name, email, password } = registrationFields(req.body);
      let user;
      try {
        user = await User.create({
          name,
          email,
          passwordHash: await bcrypt.hash(password, PASSWORD_ROUNDS),
        });
      } catch (err) {
        if (err.code === 11000) throw new HttpError(409, 'An account with that email already exists');
        throw err;
      }

      setSessionCookie(res, user, config);
      res.status(201).json({ user: publicUser(user) });
    }),

    login: asyncHandler(async (req, res) => {
      const { email, password } = loginFields(req.body);
      const user = await User.findOne({ email }).select('+passwordHash +tokenVersion');
      const passwordHash = user ? user.passwordHash : await DUMMY_PASSWORD_HASH;
      const matches = await bcrypt.compare(password, passwordHash);
      if (!user || !matches) {
        throw new HttpError(401, 'Email or password is incorrect');
      }

      setSessionCookie(res, user, config);
      res.json({ user: publicUser(user) });
    }),

    logout: asyncHandler(async (req, res) => {
      await revokeSessionToken(req.cookies && req.cookies[AUTH_COOKIE], config);
      clearSessionCookie(res, config);
      res.status(200).json({ message: 'Logged out' });
    }),

    current: (req, res) => res.json({ user: publicUser(req.user) }),
  };
}

module.exports = { createAuthController, loginFields, registrationFields };

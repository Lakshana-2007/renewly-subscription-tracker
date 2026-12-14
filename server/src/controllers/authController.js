const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError, asyncHandler } = require('../middleware/errorHandler');
const {
  AUTH_COOKIE,
  TOKEN_AUDIENCE,
  TOKEN_ISSUER,
  cookieOptions,
  setSessionCookie,
} = require('../middleware/auth');

const PASSWORD_ROUNDS = 12;
const PASSWORD_MAX_BYTES = 72;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUMMY_PASSWORD_HASH = bcrypt.hash(crypto.randomBytes(32).toString('hex'), PASSWORD_ROUNDS);

function registrationFields(body = {}) {
  const details = {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!name || name.length > 80) details.name = 'Enter a name of 1 to 80 characters';
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) details.email = 'Enter a valid email address';
  if (
    Buffer.byteLength(password, 'utf8') < 12
    || Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES
  ) details.password = 'Password must be 12 to 72 bytes';
  if (Object.keys(details).length) throw new HttpError(400, 'Validation failed', details);
  return { name, email, password };
}

function loginFields(body = {}) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  return { email, password };
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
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
      } catch (error) {
        if (error.code === 11000) {
          throw new HttpError(409, 'An account with that email already exists');
        }
        throw error;
      }
      setSessionCookie(res, user, config);
      res.status(201).json({ user: publicUser(user) });
    }),

    login: asyncHandler(async (req, res) => {
      const { email, password } = loginFields(req.body);
      const user = email ? await User.findOne({ email }).select('+passwordHash +tokenVersion') : null;
      const passwordHash = user ? user.passwordHash : await DUMMY_PASSWORD_HASH;
      const withinLimit = Buffer.byteLength(password, 'utf8') <= PASSWORD_MAX_BYTES;
      const matches = await bcrypt.compare(password.slice(0, PASSWORD_MAX_BYTES), passwordHash);
      if (!user || !withinLimit || !matches) throw new HttpError(401, 'Email or password is incorrect');

      setSessionCookie(res, user, config);
      res.json({ user: publicUser(user) });
    }),

    current: asyncHandler(async (req, res) => {
      res.json({ user: publicUser(req.user) });
    }),

    logout: asyncHandler(async (req, res) => {
      const token = req.cookies && req.cookies[AUTH_COOKIE];
      if (token) {
        try {
          const payload = jwt.verify(token, config.jwtSecret, {
            algorithms: ['HS256'],
            issuer: TOKEN_ISSUER,
            audience: TOKEN_AUDIENCE,
          });
          await User.findByIdAndUpdate(payload.sub, { $inc: { tokenVersion: 1 } });
        } catch (error) {
          if (!(error instanceof jwt.JsonWebTokenError)) throw error;
        }
      }
      const clearOptions = cookieOptions(config);
      delete clearOptions.maxAge;
      res.clearCookie(AUTH_COOKIE, clearOptions);
      res.json({ message: 'Logged out' });
    }),
  };
}

module.exports = { createAuthController };

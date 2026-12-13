const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError, asyncHandler } = require('./errorHandler');

const AUTH_COOKIE = 'renewly_session';
const TOKEN_ISSUER = 'renewly-api';
const TOKEN_AUDIENCE = 'renewly-client';
const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

function cookieOptions(config) {
  return {
    httpOnly: true,
    secure: config.secureCookies,
    sameSite: 'lax',
    path: '/api',
    maxAge: SESSION_MAX_AGE,
  };
}

function createSessionToken(user, config) {
  return jwt.sign(
    { sub: user._id.toString(), ver: user.tokenVersion || 0 },
    config.jwtSecret,
    { algorithm: 'HS256', audience: TOKEN_AUDIENCE, expiresIn: '7d', issuer: TOKEN_ISSUER }
  );
}

function setSessionCookie(res, user, config) {
  res.cookie(AUTH_COOKIE, createSessionToken(user, config), cookieOptions(config));
}

function clearSessionCookie(res, config) {
  const { maxAge: _maxAge, ...options } = cookieOptions(config);
  res.clearCookie(AUTH_COOKIE, options);
}

async function revokeSessionToken(token, config) {
  if (!token) return;
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, {
      algorithms: ['HS256'],
      audience: TOKEN_AUDIENCE,
      issuer: TOKEN_ISSUER,
    });
  } catch (err) {
    if (err instanceof jwt.JsonWebTokenError) return;
    throw err;
  }
  if (
    typeof payload.sub === 'string'
    && /^[a-f\d]{24}$/i.test(payload.sub)
    && Number.isInteger(payload.ver)
    && payload.ver >= 0
  ) {
    await User.updateOne(
      { _id: payload.sub, tokenVersion: payload.ver },
      { $inc: { tokenVersion: 1 } }
    );
  }
}

function requireAuth(config) {
  return asyncHandler(async (req, _res, next) => {
    const token = req.cookies && req.cookies[AUTH_COOKIE];
    if (!token) throw new HttpError(401, 'Authentication required');

    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret, {
        algorithms: ['HS256'],
        audience: TOKEN_AUDIENCE,
        issuer: TOKEN_ISSUER,
      });
    } catch {
      throw new HttpError(401, 'Authentication required');
    }

    if (typeof payload.sub !== 'string' || !/^[a-f\d]{24}$/i.test(payload.sub)) {
      throw new HttpError(401, 'Authentication required');
    }

    const user = await User.findById(payload.sub).select('_id name email +tokenVersion');
    if (!user || payload.ver !== user.tokenVersion) throw new HttpError(401, 'Authentication required');
    req.user = user;
    next();
  });
}

function verifyRequestOrigin(allowedOrigin) {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  return (req, _res, next) => {
    if (safeMethods.has(req.method)) return next();
    if (req.get('origin') !== allowedOrigin) {
      return next(new HttpError(403, 'Request origin is not allowed'));
    }
    return next();
  };
}

function publicUser(user) {
  return { id: user._id.toString(), name: user.name, email: user.email };
}

module.exports = {
  AUTH_COOKIE,
  TOKEN_ISSUER,
  TOKEN_AUDIENCE,
  clearSessionCookie,
  cookieOptions,
  createSessionToken,
  publicUser,
  requireAuth,
  revokeSessionToken,
  setSessionCookie,
  verifyRequestOrigin,
};

const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { HttpError, asyncHandler } = require('./errorHandler');

const AUTH_COOKIE = 'renewly_session';
const TOKEN_ISSUER = 'renewly-api';
const TOKEN_AUDIENCE = 'renewly-client';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function cookieOptions(config) {
  return {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: 'lax',
    path: '/api',
    maxAge: SESSION_MS,
  };
}

function setSessionCookie(res, user, config) {
  const token = jwt.sign(
    { tokenVersion: user.tokenVersion || 0 },
    config.jwtSecret,
    {
      algorithm: 'HS256',
      subject: user.id,
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
      expiresIn: '7d',
    }
  );
  res.cookie(AUTH_COOKIE, token, cookieOptions(config));
}

function verifyRequestOrigin(clientOrigin) {
  return (req, _res, next) => {
    if (STATE_CHANGING_METHODS.has(req.method) && req.get('Origin') !== clientOrigin) {
      return next(new HttpError(403, 'Request origin is not allowed'));
    }
    next();
  };
}

function requireAuth(config) {
  return asyncHandler(async (req, _res, next) => {
    const token = req.cookies && req.cookies[AUTH_COOKIE];
    if (!token) throw new HttpError(401, 'Authentication required');

    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret, {
        algorithms: ['HS256'],
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
      });
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        throw new HttpError(401, 'Authentication required');
      }
      throw error;
    }

    const user = await User.findById(payload.sub).select('+tokenVersion');
    if (!user || user.tokenVersion !== payload.tokenVersion) {
      throw new HttpError(401, 'Authentication required');
    }
    req.user = user;
    next();
  });
}

module.exports = {
  AUTH_COOKIE,
  TOKEN_AUDIENCE,
  TOKEN_ISSUER,
  cookieOptions,
  setSessionCookie,
  verifyRequestOrigin,
  requireAuth,
};

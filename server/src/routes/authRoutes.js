const { rateLimit } = require('express-rate-limit');
const { createAuthController } = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');

function createAuthRoutes(config) {
  const router = require('express').Router();
  const controller = createAuthController(config);
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    skip: () => config.nodeEnv === 'test',
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many authentication attempts. Try again later.', details: {} },
  });

  router.post('/register', limiter, controller.register);
  router.post('/login', limiter, controller.login);
  router.post('/logout', controller.logout);
  router.get('/me', requireAuth(config), controller.current);
  return router;
}

module.exports = createAuthRoutes;

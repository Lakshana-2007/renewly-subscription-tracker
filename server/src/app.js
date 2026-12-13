const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const loadConfig = require('./config/env');
const createAuthRoutes = require('./routes/authRoutes');
const { requireAuth, verifyRequestOrigin } = require('./middleware/auth');
const subscriptionRoutes = require('./routes/subscriptionRoutes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

function createApp(config = loadConfig()) {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', 1);
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  app.use(verifyRequestOrigin(config.clientOrigin));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', createAuthRoutes(config));
  app.use('/api/subscriptions', requireAuth(config), subscriptionRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = createApp;

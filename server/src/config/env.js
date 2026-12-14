const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  const jwtSecret = env.JWT_SECRET || '';
  if (Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must be at least 32 bytes');
  }

  const clientOrigin = env.CLIENT_ORIGIN
    || (nodeEnv === 'development' ? 'http://localhost:5173' : '');
  if (!clientOrigin) throw new Error('CLIENT_ORIGIN is required outside development');

  const port = Number(env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port');
  }

  return {
    nodeEnv,
    jwtSecret,
    mongoUri: env.MONGODB_URI || '',
    clientOrigin,
    port,
    trustProxy: env.TRUST_PROXY === '1',
  };
}

module.exports = loadConfig;

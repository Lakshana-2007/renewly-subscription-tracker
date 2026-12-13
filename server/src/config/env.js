const DEFAULT_CLIENT_ORIGIN = 'http://localhost:5173';

function isMongoUri(value) {
  if (typeof value !== 'string' || /\s/.test(value)) return false;
  const match = /^mongodb(?:\+srv)?:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(value);
  if (!match) return false;
  const authority = match[1];
  const hosts = authority.slice(authority.lastIndexOf('@') + 1);
  return hosts.length > 0 && hosts.split(',').every((host) => host.length > 0);
}

function loadConfig({ env = process.env, requireDatabase = false } = {}) {
  const nodeEnv = env.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  const jwtSecret = env.JWT_SECRET;
  if (
    typeof jwtSecret !== 'string'
    || Buffer.byteLength(jwtSecret, 'utf8') < 32
    || jwtSecret.toLowerCase().includes('replace-with')
  ) {
    throw new Error('JWT_SECRET must contain at least 32 bytes');
  }

  const clientOrigin = env.CLIENT_ORIGIN || (nodeEnv === 'production' ? '' : DEFAULT_CLIENT_ORIGIN);
  let parsedOrigin;
  try {
    parsedOrigin = new URL(clientOrigin);
  } catch {
    throw new Error('CLIENT_ORIGIN must be a valid origin URL');
  }
  if (
    !['http:', 'https:'].includes(parsedOrigin.protocol)
    || parsedOrigin.origin !== clientOrigin.replace(/\/$/, '')
    || (nodeEnv === 'production' && parsedOrigin.protocol !== 'https:')
  ) {
    throw new Error('CLIENT_ORIGIN must be an origin URL (HTTPS in production)');
  }

  const port = env.PORT === undefined ? 5000 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  const trustProxyValue = env.TRUST_PROXY === undefined ? '0' : env.TRUST_PROXY;
  if (!['0', '1'].includes(trustProxyValue)) {
    throw new Error('TRUST_PROXY must be 0 or 1');
  }

  const mongoUri = env.MONGODB_URI || '';
  if (requireDatabase && !isMongoUri(mongoUri)) {
    throw new Error('MONGODB_URI must be a valid MongoDB connection URI');
  }

  return {
    nodeEnv,
    jwtSecret,
    clientOrigin: parsedOrigin.origin,
    port,
    mongoUri,
    secureCookies: nodeEnv === 'production',
    trustProxy: trustProxyValue === '1',
  };
}

module.exports = loadConfig;

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const createApp = require('./app');
const connectDB = require('./config/db');
const loadConfig = require('./config/env');

function redactMessage(message) {
  let safeMessage = String(message || 'No error message provided');
  safeMessage = safeMessage.replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, '[MongoDB URI redacted]');
  safeMessage = safeMessage.replace(/([a-z0-9._%+-]+):([^@/\s]+)@/gi, '[credentials-redacted]@');
  safeMessage = safeMessage.replace(/\b(password|secret|token|authorization)\s*[:=]\s*[^,\s;]+/gi, '$1=[redacted]');

  const uriMatch = /^mongodb(?:\+srv)?:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(process.env.MONGODB_URI || '');
  if (uriMatch) {
    const hosts = uriMatch[1].slice(uriMatch[1].lastIndexOf('@') + 1).split(',');
    for (const host of hosts) {
      const hostname = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
      if (hostname) safeMessage = safeMessage.replace(new RegExp(hostname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '[MongoDB host]');
    }
  }
  return safeMessage;
}

function logStartupError(error, stage) {
  console.error(`Startup failed during ${stage}.`);
  const seen = new Set();
  const logOne = (label, current) => {
    if (!current || typeof current !== 'object' || seen.has(current)) return;
    seen.add(current);
    console.error(`${label} name: ${current.name || 'unknown'}`);
    console.error(`${label} code: ${current.code || current.codeName || current.errno || 'none'}`);
    console.error(`${label} message: ${redactMessage(current.message)}`);
    if (current.syscall) console.error(`${label} syscall: ${redactMessage(current.syscall)}`);
  };

  logOne('Startup error', error);
  if (error && error.cause) logOne('Nested cause', error.cause);

  const servers = error && error.reason && error.reason.servers;
  if (servers instanceof Map) {
    let index = 0;
    for (const server of servers.values()) {
      if (server && server.error) logOne(`MongoDB server diagnostic ${++index}`, server.error);
    }
  }
}

(async () => {
  let stage = 'environment validation';
  try {
    const config = loadConfig({ requireDatabase: true });
    stage = 'MongoDB connection';
    await connectDB(config.mongoUri);
    stage = 'HTTP server startup';
    await new Promise((resolve, reject) => {
      const server = createApp(config).listen(config.port, () => {
        console.log(`API listening on port ${config.port}`);
        resolve();
      });
      server.once('error', reject);
    });
  } catch (err) {
    logStartupError(err, stage);
    process.exit(1);
  }
})();

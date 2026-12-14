const createApp = require('./app');
const connectDB = require('./config/db');
const loadConfig = require('./config/env');

(async () => {
  try {
    const config = loadConfig();
    await connectDB(config.mongoUri);
    createApp(config).listen(config.port, () => console.log(`API listening on port ${config.port}`));
  } catch (err) {
    console.error('Failed to start server:', err.name, err.message);
    process.exit(1);
  }
})();

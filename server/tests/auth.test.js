const crypto = require('crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const User = require('../src/models/User');
const Subscription = require('../src/models/Subscription');
const { AUTH_COOKIE, cookieOptions } = require('../src/middleware/auth');

const CLIENT_ORIGIN = 'http://localhost:5173';
const TEST_CONFIG = {
  nodeEnv: 'test',
  jwtSecret: crypto.randomBytes(32).toString('hex'),
  clientOrigin: CLIENT_ORIGIN,
  trustProxy: false,
};
const PASSWORD = 'a-secure-test-password';
let mongod;
let app;

async function register(email = 'person@example.com', password = PASSWORD) {
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/register').set('Origin', CLIENT_ORIGIN).send({
    name: 'Test User',
    email,
    password,
  });
  return { agent, response };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongod.getUri());
  app = createApp(TEST_CONFIG);
}, 300000);
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Subscription.deleteMany({})]);
});
afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

describe('registration and login', () => {
  test('registers with a password hash and an HttpOnly session cookie', async () => {
    const { response } = await register();
    expect(response.status).toBe(201);
    expect(response.body.user).toEqual({
      id: expect.any(String),
      name: 'Test User',
      email: 'person@example.com',
    });
    expect(JSON.stringify(response.body)).not.toContain('password');
    const cookie = response.headers['set-cookie'][0];
    expect(cookie).toContain(`${AUTH_COOKIE}=`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api');
    const user = await User.findOne({ email: 'person@example.com' }).select('+passwordHash');
    expect(user.passwordHash).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, user.passwordHash)).toBe(true);
  });

  test('validates registration and rejects duplicate case-insensitive emails', async () => {
    const invalid = await request(app).post('/api/auth/register').set('Origin', CLIENT_ORIGIN).send({
      name: '',
      email: 'not-an-email',
      password: 'short',
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.details).toEqual(expect.objectContaining({
      name: expect.any(String),
      email: expect.any(String),
      password: expect.any(String),
    }));

    await register();
    const duplicate = await request(app).post('/api/auth/register').set('Origin', CLIENT_ORIGIN).send({
      name: 'Another User',
      email: 'PERSON@example.com',
      password: PASSWORD,
    });
    expect(duplicate.status).toBe(409);
    expect(await User.countDocuments()).toBe(1);
  });

  test('logs in with valid credentials and returns the current account', async () => {
    await register();
    const agent = request.agent(app);
    const response = await agent.post('/api/auth/login').set('Origin', CLIENT_ORIGIN).send({
      email: 'PERSON@example.com',
      password: PASSWORD,
    });
    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe('person@example.com');
    const current = await agent.get('/api/auth/me');
    expect(current.status).toBe(200);
    expect(current.body.user.id).toBe(response.body.user.id);
  });

  test('rejects invalid credentials with a generic message', async () => {
    await register();
    const existing = await request(app).post('/api/auth/login').set('Origin', CLIENT_ORIGIN).send({
      email: 'person@example.com',
      password: 'wrong-password',
    });
    const missing = await request(app).post('/api/auth/login').set('Origin', CLIENT_ORIGIN).send({
      email: 'missing@example.com',
      password: 'wrong-password',
    });
    expect(existing.status).toBe(401);
    expect(missing.status).toBe(401);
    expect(existing.body.message).toBe(missing.body.message);
  });
});

describe('session security', () => {
  test('uses secure HttpOnly cookie attributes in production', () => {
    const options = cookieOptions({ nodeEnv: 'production' });
    expect(options).toEqual(expect.objectContaining({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api',
    }));
  });

  test('requires a valid cookie for protected routes', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/subscriptions')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Cookie', `${AUTH_COOKIE}=invalid`)).status).toBe(401);
  });

  test('logout clears the cookie and invalidates the session token', async () => {
    const { agent, response } = await register();
    const oldCookie = response.headers['set-cookie'][0].split(';')[0];
    const logout = await agent.post('/api/auth/logout').set('Origin', CLIENT_ORIGIN);
    expect(logout.status).toBe(200);
    expect(logout.headers['set-cookie'][0]).toContain('Expires=');
    expect((await request(app).get('/api/auth/me').set('Cookie', oldCookie)).status).toBe(401);
  });

  test('requires the configured origin for state-changing requests', async () => {
    const response = await request(app).post('/api/auth/register').set('Origin', 'https://evil.example').send({
      name: 'Test User',
      email: 'person@example.com',
      password: PASSWORD,
    });
    expect(response.status).toBe(403);
    expect(await User.countDocuments()).toBe(0);
  });

  test('rate-limits repeated failed login attempts', async () => {
    const limitedApp = createApp({ ...TEST_CONFIG, nodeEnv: 'development' });
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await request(limitedApp)
        .post('/api/auth/login')
        .set('Origin', CLIENT_ORIGIN)
        .send({ email: `unknown-${attempt}@example.com`, password: PASSWORD });
      expect(response.status).toBe(401);
    }
    const limited = await request(limitedApp)
      .post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .send({ email: 'blocked@example.com', password: PASSWORD });
    expect(limited.status).toBe(429);
  }, 15000);
});

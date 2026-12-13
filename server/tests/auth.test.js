const crypto = require('crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.CLIENT_ORIGIN = 'http://localhost:5173';

const createApp = require('../src/app');
const User = require('../src/models/User');
const Subscription = require('../src/models/Subscription');
const {
  AUTH_COOKIE,
  TOKEN_AUDIENCE,
  TOKEN_ISSUER,
  cookieOptions,
} = require('../src/middleware/auth');
const loadConfig = require('../src/config/env');

const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN;
const PASSWORD = 'a-secure-test-password';
const validSubscription = (overrides = {}) => ({
  name: 'Cloud Storage',
  amount: 120,
  currency: 'INR',
  billingCycle: 'monthly',
  category: 'productivity',
  nextRenewal: '2027-01-15',
  ...overrides,
});

let mongod;
let app;

async function register(name, email, password = PASSWORD) {
  const agent = request.agent(app);
  const response = await agent
    .post('/api/auth/register')
    .set('Origin', CLIENT_ORIGIN)
    .send({ name, email, password });
  return { agent, response };
}

async function createUser(email, password = PASSWORD) {
  return User.create({
    name: 'Test User',
    email,
    passwordHash: await bcrypt.hash(password, 4),
  });
}

async function createOwnedSubscription(agent, data = validSubscription()) {
  return agent
    .post('/api/subscriptions')
    .set('Origin', CLIENT_ORIGIN)
    .send(data);
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongod.getUri());
  app = createApp();
}, 300000);

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Subscription.deleteMany({})]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

describe('registration and password handling', () => {
  test('registers a user, hashes the password, and returns only public account data', async () => {
    const { response } = await register('Renewly User', 'Person@Example.com');
    expect(response.status).toBe(201);
    expect(response.body.user).toEqual({
      id: expect.any(String),
      name: 'Renewly User',
      email: 'person@example.com',
    });
    expect(JSON.stringify(response.body)).not.toMatch(/password|hash/i);
    expect(response.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
    expect(response.headers['set-cookie'][0]).toMatch(/SameSite=Lax/i);
    expect(response.headers['set-cookie'][0]).not.toMatch(/;\s*Secure/i);

    const saved = await User.findById(response.body.user.id).select('+passwordHash');
    expect(saved.passwordHash).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, saved.passwordHash)).toBe(true);
    expect(JSON.stringify(saved)).not.toMatch(/passwordHash/i);
  });

  test('rejects duplicate email addresses case-insensitively', async () => {
    await register('First User', 'person@example.com');
    const duplicate = await request(app)
      .post('/api/auth/register')
      .set('Origin', CLIENT_ORIGIN)
      .send({ name: 'Second User', email: 'PERSON@example.com', password: PASSWORD });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toEqual(expect.objectContaining({
      message: expect.any(String),
      details: expect.any(Object),
    }));
  });

  test('validates registration input and password length', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Origin', CLIENT_ORIGIN)
      .send({ name: '', email: 'not-an-email', password: 'short' });
    expect(response.status).toBe(400);
    expect(response.body.details).toEqual(expect.objectContaining({
      name: expect.any(String),
      email: expect.any(String),
      password: expect.any(String),
    }));

    const oversizedUtf8Password = await request(app)
      .post('/api/auth/register')
      .set('Origin', CLIENT_ORIGIN)
      .send({ name: 'Unicode', email: 'unicode@example.com', password: '😀'.repeat(19) });
    expect(oversizedUtf8Password.status).toBe(400);
    expect(oversizedUtf8Password.body.details.password).toBeDefined();
  });
});

describe('login and session endpoints', () => {
  test('logs in with a correct password and returns no password data', async () => {
    await createUser('login@example.com');
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .send({ email: 'LOGIN@example.com', password: PASSWORD });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: expect.any(String),
        name: 'Test User',
        email: 'login@example.com',
      },
    });
    expect(JSON.stringify(response.body)).not.toMatch(/password|hash/i);
    expect(response.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
  });

  test('rejects an incorrect password without revealing whether the email exists', async () => {
    await createUser('login@example.com');
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .send({ email: 'login@example.com', password: 'another-wrong-password' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .send({ email: 'missing@example.com', password: 'another-wrong-password' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
  });

  test('returns current account data and clears the session on logout', async () => {
    const { agent, response: registered } = await register('Session User', 'session@example.com');
    const originalCookie = registered.headers['set-cookie'][0].split(';')[0];
    const current = await agent.get('/api/auth/me');
    expect(current.status).toBe(200);
    expect(current.body.user).toEqual({
      id: registered.body.user.id,
      name: 'Session User',
      email: 'session@example.com',
    });

    const logout = await agent.post('/api/auth/logout').set('Origin', CLIENT_ORIGIN);
    expect(logout.status).toBe(200);
    expect(logout.headers['set-cookie'][0]).toMatch(/Expires=Thu, 01 Jan 1970/i);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Cookie', originalCookie)).status).toBe(401);
  });

  test('rejects missing, invalid, and expired authentication cookies', async () => {
    expect((await request(app).get('/api/subscriptions')).status).toBe(401);

    const invalid = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE}=not-a-jwt`);
    expect(invalid.status).toBe(401);

    const expiredToken = jwt.sign(
      { sub: new mongoose.Types.ObjectId().toString() },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
        audience: TOKEN_AUDIENCE,
        expiresIn: '-1s',
        issuer: TOKEN_ISSUER,
      }
    );
    const expired = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE}=${expiredToken}`);
    expect(expired.status).toBe(401);
  });
});

describe('user-owned subscription access', () => {
  test('creates records for the authenticated user and ignores a spoofed owner id', async () => {
    const { agent: ownerAgent, response: ownerResponse } = await register('Owner', 'owner@example.com');
    const { response: otherResponse } = await register('Other', 'other@example.com');
    const created = await createOwnedSubscription(ownerAgent, { ...validSubscription(), userId: otherResponse.body.user.id });

    expect(created.status).toBe(201);
    expect(created.body.userId).toBeUndefined();
    const saved = await Subscription.findById(created.body._id);
    expect(saved.userId.toString()).toBe(ownerResponse.body.user.id);
    const attemptedOwnerChange = await ownerAgent
      .patch(`/api/subscriptions/${created.body._id}`)
      .set('Origin', CLIENT_ORIGIN)
      .send({ userId: otherResponse.body.user.id });
    expect(attemptedOwnerChange.status).toBe(200);
    expect((await Subscription.findById(created.body._id)).userId.toString()).toBe(ownerResponse.body.user.id);
    expect((await ownerAgent.get('/api/subscriptions')).body).toHaveLength(1);
    expect((await ownerAgent.get(`/api/subscriptions/${created.body._id}`)).status).toBe(200);
  });

  test('does not expose another user’s records through list or individual reads', async () => {
    const { agent: ownerAgent } = await register('Owner', 'owner@example.com');
    const { agent: otherAgent } = await register('Other', 'other@example.com');
    const created = await createOwnedSubscription(ownerAgent);

    expect((await otherAgent.get('/api/subscriptions')).body).toEqual([]);
    const response = await otherAgent.get(`/api/subscriptions/${created.body._id}`);
    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Subscription not found');
  });

  test('prevents cross-user update, delete, and renewal attempts', async () => {
    const { agent: ownerAgent } = await register('Owner', 'owner@example.com');
    const { agent: otherAgent } = await register('Other', 'other@example.com');
    const created = await createOwnedSubscription(ownerAgent);
    const path = `/api/subscriptions/${created.body._id}`;

    expect((await otherAgent.patch(path).set('Origin', CLIENT_ORIGIN).send({ amount: 1 })).status).toBe(404);
    expect((await otherAgent.delete(path).set('Origin', CLIENT_ORIGIN)).status).toBe(404);
    expect((await otherAgent.post(`${path}/renew`).set('Origin', CLIENT_ORIGIN)).status).toBe(404);
    expect((await ownerAgent.get(path)).body.amount).toBe(120);
    expect(await Subscription.countDocuments()).toBe(1);
  });

  test('scopes summary aggregation to the authenticated user', async () => {
    const { agent: firstAgent } = await register('First', 'first@example.com');
    const { agent: secondAgent } = await register('Second', 'second@example.com');
    await createOwnedSubscription(firstAgent, validSubscription({ amount: 10 }));
    await createOwnedSubscription(secondAgent, validSubscription({ amount: 900 }));

    const summary = await firstAgent.get('/api/subscriptions/summary');
    expect(summary.body.byCurrency).toEqual([
      { currency: 'INR', count: 1, monthly: 10, yearly: 120 },
    ]);
  });

  test('keeps legacy records without an owner invisible', async () => {
    const { agent } = await register('New User', 'new@example.com');
    await Subscription.create(validSubscription({ name: 'Unowned legacy record' }));

    expect((await agent.get('/api/subscriptions')).body).toEqual([]);
    expect((await agent.get('/api/subscriptions/summary')).body.byCurrency).toEqual([]);
  });
});

describe('authentication security configuration', () => {
  test('uses secure production cookie attributes and validates required secrets', async () => {
    expect(cookieOptions({ secureCookies: true })).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api',
      maxAge: 604800000,
    });
    expect(() => loadConfig({
      env: {
        NODE_ENV: 'test',
        JWT_SECRET: 'too-short',
        CLIENT_ORIGIN,
      },
    })).toThrow('JWT_SECRET');

    const productionConfig = loadConfig({
      env: {
        NODE_ENV: 'production',
        JWT_SECRET: crypto.randomBytes(32).toString('hex'),
        CLIENT_ORIGIN: 'https://renewly.example',
        MONGODB_URI: 'mongodb://host1.example:27017,host2.example:27017/renewly',
        PORT: '5000',
        TRUST_PROXY: '1',
      },
      requireDatabase: true,
    });
    expect(productionConfig.secureCookies).toBe(true);
    expect(productionConfig.trustProxy).toBe(true);
    expect(() => loadConfig({
      env: {
        NODE_ENV: 'test',
        JWT_SECRET: crypto.randomBytes(32).toString('hex'),
        CLIENT_ORIGIN,
        TRUST_PROXY: 'localhost',
      },
    })).toThrow('TRUST_PROXY');
    expect(() => loadConfig({
      env: {
        NODE_ENV: 'test',
        JWT_SECRET: crypto.randomBytes(32).toString('hex'),
        CLIENT_ORIGIN,
        MONGODB_URI: 'mongodb://',
      },
      requireDatabase: true,
    })).toThrow('MONGODB_URI');
  });

  test('allows credentialed CORS only for the configured frontend origin', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('Origin', CLIENT_ORIGIN);
    expect(response.headers['access-control-allow-origin']).toBe(CLIENT_ORIGIN);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  test('rejects state-changing requests from an untrusted origin', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Origin', 'https://attacker.example')
      .send({ name: 'Attacker', email: 'attacker@example.com', password: PASSWORD });
    expect(response.status).toBe(403);
  });

  test('rate-limits repeated failed login attempts', async () => {
    const rateLimitedApp = createApp({ ...loadConfig(), nodeEnv: 'development' });
    const compareSpy = jest.spyOn(bcrypt, 'compare').mockResolvedValue(false);
    try {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const response = await request(rateLimitedApp)
          .post('/api/auth/login')
          .set('Origin', CLIENT_ORIGIN)
          .send({ email: 'unknown@example.com', password: PASSWORD });
        expect(response.status).toBe(401);
      }

      const limited = await request(rateLimitedApp)
        .post('/api/auth/login')
        .set('Origin', CLIENT_ORIGIN)
        .send({ email: 'unknown@example.com', password: PASSWORD });
      expect(limited.status).toBe(429);
      expect(limited.body).toEqual(expect.objectContaining({
        message: expect.any(String),
        details: expect.any(Object),
      }));
    } finally {
      compareSpy.mockRestore();
    }
  });
});

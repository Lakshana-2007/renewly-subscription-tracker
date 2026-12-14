// Integration tests: real Express app + real Mongoose against an in-memory MongoDB.
const crypto = require('crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const Subscription = require('../src/models/Subscription');
const User = require('../src/models/User');

const CLIENT_ORIGIN = 'http://localhost:5173';
const TEST_CONFIG = {
  nodeEnv: 'test',
  jwtSecret: crypto.randomBytes(32).toString('hex'),
  clientOrigin: CLIENT_ORIGIN,
  trustProxy: false,
};

let mongod;
let app;
let authAgent;
let userId;

const valid = (over = {}) => ({
  name: 'Netflix', amount: 649, currency: 'INR', billingCycle: 'monthly',
  category: 'entertainment', nextRenewal: '2026-12-20', ...over,
});

const write = (method, path) => authAgent[method](path).set('Origin', CLIENT_ORIGIN);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongod.getUri());
  app = createApp(TEST_CONFIG);
}, 300000);
afterAll(async () => { await mongoose.disconnect(); if (mongod) await mongod.stop(); });
beforeEach(async () => {
  await Promise.all([Subscription.deleteMany({}), User.deleteMany({})]);
  authAgent = request.agent(app);
  const registered = await write('post', '/api/auth/register').send({
    name: 'Test User',
    email: 'test@example.com',
    password: 'a-secure-test-password',
  });
  expect(registered.status).toBe(201);
  userId = registered.body.user.id;
});
afterEach(async () => {
  await Promise.all([Subscription.deleteMany({}), User.deleteMany({})]);
});

describe('POST /api/subscriptions', () => {
  test('creates a subscription and returns computed monthlyCost', async () => {
    const res = await write('post', '/api/subscriptions').send(valid({ amount: 1200, billingCycle: 'yearly' }));
    expect(res.status).toBe(201);
    expect(res.body.monthlyCost).toBe(100);
    expect(await Subscription.countDocuments()).toBe(1);
  });
  test('rejects missing/invalid fields with field-level details', async () => {
    const res = await write('post', '/api/subscriptions').send({ amount: -5, billingCycle: 'daily' });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual(expect.objectContaining({ name: expect.any(String), amount: expect.any(String), billingCycle: expect.any(String), nextRenewal: expect.any(String) }));
  });
  test('ignores non-writable fields', async () => {
    const res = await write('post', '/api/subscriptions').send(valid({ _id: '64b7f0f0f0f0f0f0f0f0f0f0', userId: new mongoose.Types.ObjectId() }));
    expect(res.body._id).not.toBe('64b7f0f0f0f0f0f0f0f0f0f0');
    expect(String(res.body.userId)).toBe(userId);
  });
  test('returns 400 on malformed JSON', async () => {
    const res = await write('post', '/api/subscriptions').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/subscriptions', () => {
  beforeEach(() => Subscription.create([
    valid({ name: 'Netflix', userId }),
    valid({ name: 'Notion', category: 'productivity', userId }),
    valid({ name: 'Gym', category: 'health', active: false, userId }),
  ]));
  test('filters by category, active and search term', async () => {
    expect((await authAgent.get('/api/subscriptions?category=productivity')).body).toHaveLength(1);
    expect((await authAgent.get('/api/subscriptions?active=false')).body.map((s) => s.name)).toEqual(['Gym']);
    expect((await authAgent.get('/api/subscriptions?q=net')).body[0].name).toBe('Netflix');
  });
  test('treats regex characters in q literally', async () => {
    const res = await authAgent.get('/api/subscriptions?q=.*');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });
  test('rejects bad upcomingDays', async () => {
    expect((await authAgent.get('/api/subscriptions?upcomingDays=abc')).status).toBe(400);
  });
});

describe('item routes', () => {
  test('400 for invalid id, 404 for unknown id', async () => {
    expect((await authAgent.get('/api/subscriptions/not-an-id')).status).toBe(400);
    expect((await authAgent.get('/api/subscriptions/64b7f0f0f0f0f0f0f0f0f0f0')).status).toBe(404);
  });
  test('PATCH updates and re-validates', async () => {
    const { body } = await write('post', '/api/subscriptions').send(valid());
    const ok = await write('patch', `/api/subscriptions/${body._id}`).send({ amount: 799 });
    expect(ok.body.amount).toBe(799);
    const bad = await write('patch', `/api/subscriptions/${body._id}`).send({ amount: -1 });
    expect(bad.status).toBe(400);
  });
  test('DELETE removes the document', async () => {
    const { body } = await write('post', '/api/subscriptions').send(valid());
    expect((await write('delete', `/api/subscriptions/${body._id}`)).status).toBe(204);
    expect(await Subscription.countDocuments()).toBe(0);
  });
  test('renew advances nextRenewal by one cycle; paused subscriptions return 409', async () => {
    const { body } = await write('post', '/api/subscriptions').send(valid({ nextRenewal: '2026-01-31' }));
    const res = await write('post', `/api/subscriptions/${body._id}/renew`);
    expect(res.body.nextRenewal.slice(0, 10)).toBe('2026-02-28');
    const paused = await write('post', '/api/subscriptions').send(valid({ active: false }));
    expect((await write('post', `/api/subscriptions/${paused.body._id}/renew`)).status).toBe(409);
  });
  test('does not expose another account’s subscription', async () => {
    const { body } = await write('post', '/api/subscriptions').send(valid());
    const otherAgent = request.agent(app);
    await otherAgent.post('/api/auth/register').set('Origin', CLIENT_ORIGIN).send({
      name: 'Other User',
      email: 'other@example.com',
      password: 'another-secure-password',
    });
    expect((await otherAgent.get('/api/subscriptions')).body).toHaveLength(0);
    expect((await otherAgent.get(`/api/subscriptions/${body._id}`)).status).toBe(404);
    expect((await otherAgent.patch(`/api/subscriptions/${body._id}`).set('Origin', CLIENT_ORIGIN).send({ amount: 1 })).status).toBe(404);
    expect((await otherAgent.delete(`/api/subscriptions/${body._id}`).set('Origin', CLIENT_ORIGIN)).status).toBe(404);
    expect((await otherAgent.post(`/api/subscriptions/${body._id}/renew`).set('Origin', CLIENT_ORIGIN)).status).toBe(404);
  });
});

describe('GET /api/subscriptions/summary', () => {
  test('aggregates active subscriptions per currency and category', async () => {
    await Subscription.create([
      valid({ amount: 100, userId }),
      valid({ name: 'Cloud', amount: 1200, billingCycle: 'yearly', category: 'productivity', userId }),
      valid({ name: 'USD tool', amount: 10, currency: 'USD', category: 'productivity', userId }),
      valid({ name: 'Paused', amount: 999, active: false, userId }),
    ]);
    const { body } = await authAgent.get('/api/subscriptions/summary');
    expect(body.byCurrency).toEqual([
      { currency: 'INR', count: 2, monthly: 200, yearly: 2400 },
      { currency: 'USD', count: 1, monthly: 10, yearly: 120 },
    ]);
  });
  test('returns empty arrays when there is no data', async () => {
    const { body } = await authAgent.get('/api/subscriptions/summary');
    expect(body.byCurrency).toEqual([]);
  });
});

test('rejects subscription access without a session', async () => {
  expect((await request(app).get('/api/subscriptions')).status).toBe(401);
});

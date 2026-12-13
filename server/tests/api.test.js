// Integration tests: real Express app + real Mongoose against an in-memory MongoDB.
const crypto = require('crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
const createApp = require('../src/app');
const Subscription = require('../src/models/Subscription');
const User = require('../src/models/User');

let mongod;
let app;
let authAgent;
let testUserId;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN;

const valid = (over = {}) => ({
  name: 'Netflix', amount: 649, currency: 'INR', billingCycle: 'monthly',
  category: 'entertainment', nextRenewal: '2026-12-20', ...over,
});

function api(method, path) {
  const req = authAgent[method](path);
  return ['post', 'patch', 'delete'].includes(method) ? req.set('Origin', CLIENT_ORIGIN) : req;
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  await mongoose.connect(mongod.getUri());
  app = createApp();
}, 300000);
afterAll(async () => { await mongoose.disconnect(); if (mongod) await mongod.stop(); });
beforeEach(async () => {
  await Promise.all([Subscription.deleteMany({}), User.deleteMany({})]);
  authAgent = request.agent(app);
  const registered = await authAgent
    .post('/api/auth/register')
    .set('Origin', CLIENT_ORIGIN)
    .send({ name: 'Test User', email: 'test@example.com', password: 'a-secure-test-password' });
  testUserId = registered.body.user.id;
});
afterEach(async () => {
  await Promise.all([Subscription.deleteMany({}), User.deleteMany({})]);
});

describe('POST /api/subscriptions', () => {
  test('creates a subscription and returns computed monthlyCost', async () => {
    const res = await api('post', '/api/subscriptions').send(valid({ amount: 1200, billingCycle: 'yearly' }));
    expect(res.status).toBe(201);
    expect(res.body.monthlyCost).toBe(100);
    expect(await Subscription.countDocuments()).toBe(1);
  });
  test('rejects missing/invalid fields with field-level details', async () => {
    const res = await api('post', '/api/subscriptions').send({ amount: -5, billingCycle: 'daily' });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual(expect.objectContaining({ name: expect.any(String), amount: expect.any(String), billingCycle: expect.any(String), nextRenewal: expect.any(String) }));
  });
  test('ignores non-writable fields', async () => {
    const res = await api('post', '/api/subscriptions').send(valid({ _id: '64b7f0f0f0f0f0f0f0f0f0f0', createdAt: '2000-01-01' }));
    expect(res.body._id).not.toBe('64b7f0f0f0f0f0f0f0f0f0f0');
  });
  test('returns 400 on malformed JSON', async () => {
    const res = await api('post', '/api/subscriptions').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      message: 'Request body is not valid JSON',
      details: {},
    });
  });
  test('returns 413 when JSON exceeds the 10kb limit', async () => {
    const payload = JSON.stringify({ notes: 'x'.repeat(10 * 1024) });
    expect(Buffer.byteLength(payload, 'utf8')).toBeGreaterThan(10 * 1024);
    const res = await api('post', '/api/subscriptions')
      .set('Content-Type', 'application/json')
      .send(payload);
    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      message: 'Request body is too large',
      details: {},
    });
  });
  test('returns 400 when the request has no JSON body', async () => {
    const res = await api('post', '/api/subscriptions')
      .set('Content-Type', 'application/json');
    expect(res.status).toBe(400);
    expect(res.body).toEqual(expect.objectContaining({
      message: expect.any(String),
      details: expect.any(Object),
    }));
  });
  test('returns field validation errors for an empty JSON object', async () => {
    const res = await api('post', '/api/subscriptions').send({});
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual(expect.objectContaining({
      name: expect.any(String),
      amount: expect.any(String),
      nextRenewal: expect.any(String),
    }));
  });
});

describe('GET /api/subscriptions', () => {
  beforeEach(() => Subscription.create([
    valid({ name: 'Netflix', userId: testUserId }),
    valid({ name: 'Notion', category: 'productivity', userId: testUserId }),
    valid({ name: 'Gym', category: 'health', active: false, userId: testUserId }),
  ]));
  test('filters by category, active and search term', async () => {
    expect((await api('get', '/api/subscriptions?category=productivity')).body).toHaveLength(1);
    expect((await api('get', '/api/subscriptions?active=false')).body.map((s) => s.name)).toEqual(['Gym']);
    expect((await api('get', '/api/subscriptions?q=net')).body[0].name).toBe('Netflix');
  });
  test('treats regex characters in q literally', async () => {
    const res = await api('get', '/api/subscriptions?q=.*');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });
  test('rejects bad upcomingDays', async () => {
    expect((await api('get', '/api/subscriptions?upcomingDays=abc')).status).toBe(400);
  });
});

describe('item routes', () => {
  test('400 for invalid id, 404 for unknown id', async () => {
    expect((await api('get', '/api/subscriptions/not-an-id')).status).toBe(400);
    const missing = await api('get', '/api/subscriptions/64b7f0f0f0f0f0f0f0f0f0f0');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual(expect.objectContaining({
      message: expect.any(String),
      details: expect.any(Object),
    }));
  });
  test('PATCH updates and re-validates', async () => {
    const { body } = await api('post', '/api/subscriptions').send(valid());
    const ok = await api('patch', `/api/subscriptions/${body._id}`).send({ amount: 799 });
    expect(ok.body.amount).toBe(799);
    const bad = await api('patch', `/api/subscriptions/${body._id}`).send({ amount: -1 });
    expect(bad.status).toBe(400);
  });
  test('can pause and resume a subscription', async () => {
    const { body } = await api('post', '/api/subscriptions').send(valid());
    const paused = await api('patch', `/api/subscriptions/${body._id}`).send({ active: false });
    expect(paused.status).toBe(200);
    expect(paused.body.active).toBe(false);
    const resumed = await api('patch', `/api/subscriptions/${body._id}`).send({ active: true });
    expect(resumed.status).toBe(200);
    expect(resumed.body.active).toBe(true);
  });
  test('DELETE removes the document', async () => {
    const { body } = await api('post', '/api/subscriptions').send(valid());
    expect((await api('delete', `/api/subscriptions/${body._id}`)).status).toBe(204);
    expect(await Subscription.countDocuments()).toBe(0);
  });
  test('renew advances nextRenewal by one cycle; paused subscriptions return 409', async () => {
    const { body } = await api('post', '/api/subscriptions').send(valid({ nextRenewal: '2026-01-31' }));
    const res = await api('post', `/api/subscriptions/${body._id}/renew`);
    expect(res.body.nextRenewal.slice(0, 10)).toBe('2026-02-28');
    const paused = await api('post', '/api/subscriptions').send(valid({ active: false }));
    expect((await api('post', `/api/subscriptions/${paused.body._id}/renew`)).status).toBe(409);
  });
});

describe('GET /api/subscriptions/summary', () => {
  test('aggregates active subscriptions per currency and category', async () => {
    await Subscription.create([
      valid({ amount: 100, userId: testUserId }),
      valid({ name: 'Cloud', amount: 1200, billingCycle: 'yearly', category: 'productivity', userId: testUserId }),
      valid({ name: 'USD tool', amount: 10, currency: 'USD', category: 'productivity', userId: testUserId }),
      valid({ name: 'Paused', amount: 999, active: false, userId: testUserId }),
    ]);
    const { body } = await api('get', '/api/subscriptions/summary');
    expect(body.byCurrency).toEqual([
      { currency: 'INR', count: 2, monthly: 200, yearly: 2400 },
      { currency: 'USD', count: 1, monthly: 10, yearly: 120 },
    ]);
    expect(body.byCategory).toEqual(expect.arrayContaining([
      { currency: 'INR', category: 'entertainment', monthly: 100 },
      { currency: 'INR', category: 'productivity', monthly: 100 },
      { currency: 'USD', category: 'productivity', monthly: 10 },
    ]));
  });
  test('preserves active zero-cost totals per currency and category', async () => {
    await Subscription.create([
      valid({ amount: 0, userId: testUserId }),
      valid({ name: 'Zero utilities', amount: 0, category: 'utilities', userId: testUserId }),
      valid({ name: 'USD zero', amount: 0, currency: 'USD', userId: testUserId }),
    ]);
    const { body } = await api('get', '/api/subscriptions/summary');
    expect(body.byCurrency).toEqual([
      { currency: 'INR', count: 2, monthly: 0, yearly: 0 },
      { currency: 'USD', count: 1, monthly: 0, yearly: 0 },
    ]);
    expect(body.byCategory).toEqual(expect.arrayContaining([
      { currency: 'INR', category: 'entertainment', monthly: 0 },
      { currency: 'INR', category: 'utilities', monthly: 0 },
      { currency: 'USD', category: 'entertainment', monthly: 0 },
    ]));
  });
  test('returns empty arrays when there is no data', async () => {
    const { body } = await api('get', '/api/subscriptions/summary');
    expect(body.byCurrency).toEqual([]);
    expect(body.byCategory).toEqual([]);
  });
});

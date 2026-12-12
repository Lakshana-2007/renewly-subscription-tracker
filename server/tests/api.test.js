// Integration tests: real Express app + real Mongoose against an in-memory MongoDB.
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const Subscription = require('../src/models/Subscription');

let mongod;
let app;

const valid = (over = {}) => ({
  name: 'Netflix', amount: 649, currency: 'INR', billingCycle: 'monthly',
  category: 'entertainment', nextRenewal: '2026-12-20', ...over,
});

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
});
afterAll(async () => { await mongoose.disconnect(); if (mongod) await mongod.stop(); });
afterEach(() => Subscription.deleteMany({}));

describe('POST /api/subscriptions', () => {
  test('creates a subscription and returns computed monthlyCost', async () => {
    const res = await request(app).post('/api/subscriptions').send(valid({ amount: 1200, billingCycle: 'yearly' }));
    expect(res.status).toBe(201);
    expect(res.body.monthlyCost).toBe(100);
    expect(await Subscription.countDocuments()).toBe(1);
  });
  test('rejects missing/invalid fields with field-level details', async () => {
    const res = await request(app).post('/api/subscriptions').send({ amount: -5, billingCycle: 'daily' });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual(expect.objectContaining({ name: expect.any(String), amount: expect.any(String), billingCycle: expect.any(String), nextRenewal: expect.any(String) }));
  });
  test('ignores non-writable fields', async () => {
    const res = await request(app).post('/api/subscriptions').send(valid({ _id: '64b7f0f0f0f0f0f0f0f0f0f0', createdAt: '2000-01-01' }));
    expect(res.body._id).not.toBe('64b7f0f0f0f0f0f0f0f0f0f0');
  });
  test('returns 400 on malformed JSON', async () => {
    const res = await request(app).post('/api/subscriptions').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/subscriptions', () => {
  beforeEach(() => Subscription.create([
    valid({ name: 'Netflix' }),
    valid({ name: 'Notion', category: 'productivity' }),
    valid({ name: 'Gym', category: 'health', active: false }),
  ]));
  test('filters by category, active and search term', async () => {
    expect((await request(app).get('/api/subscriptions?category=productivity')).body).toHaveLength(1);
    expect((await request(app).get('/api/subscriptions?active=false')).body.map((s) => s.name)).toEqual(['Gym']);
    expect((await request(app).get('/api/subscriptions?q=net')).body[0].name).toBe('Netflix');
  });
  test('treats regex characters in q literally', async () => {
    const res = await request(app).get('/api/subscriptions?q=.*');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });
  test('rejects bad upcomingDays', async () => {
    expect((await request(app).get('/api/subscriptions?upcomingDays=abc')).status).toBe(400);
  });
});

describe('item routes', () => {
  test('400 for invalid id, 404 for unknown id', async () => {
    expect((await request(app).get('/api/subscriptions/not-an-id')).status).toBe(400);
    expect((await request(app).get('/api/subscriptions/64b7f0f0f0f0f0f0f0f0f0f0')).status).toBe(404);
  });
  test('PATCH updates and re-validates', async () => {
    const { body } = await request(app).post('/api/subscriptions').send(valid());
    const ok = await request(app).patch(`/api/subscriptions/${body._id}`).send({ amount: 799 });
    expect(ok.body.amount).toBe(799);
    const bad = await request(app).patch(`/api/subscriptions/${body._id}`).send({ amount: -1 });
    expect(bad.status).toBe(400);
  });
  test('DELETE removes the document', async () => {
    const { body } = await request(app).post('/api/subscriptions').send(valid());
    expect((await request(app).delete(`/api/subscriptions/${body._id}`)).status).toBe(204);
    expect(await Subscription.countDocuments()).toBe(0);
  });
  test('renew advances nextRenewal by one cycle; paused subscriptions return 409', async () => {
    const { body } = await request(app).post('/api/subscriptions').send(valid({ nextRenewal: '2026-01-31' }));
    const res = await request(app).post(`/api/subscriptions/${body._id}/renew`);
    expect(res.body.nextRenewal.slice(0, 10)).toBe('2026-02-28');
    const paused = await request(app).post('/api/subscriptions').send(valid({ active: false }));
    expect((await request(app).post(`/api/subscriptions/${paused.body._id}/renew`)).status).toBe(409);
  });
});

describe('GET /api/subscriptions/summary', () => {
  test('aggregates active subscriptions per currency and category', async () => {
    await Subscription.create([
      valid({ amount: 100 }),
      valid({ name: 'Cloud', amount: 1200, billingCycle: 'yearly', category: 'productivity' }),
      valid({ name: 'USD tool', amount: 10, currency: 'USD', category: 'productivity' }),
      valid({ name: 'Paused', amount: 999, active: false }),
    ]);
    const { body } = await request(app).get('/api/subscriptions/summary');
    expect(body.byCurrency).toEqual([
      { currency: 'INR', count: 2, monthly: 200, yearly: 2400 },
      { currency: 'USD', count: 1, monthly: 10, yearly: 120 },
    ]);
  });
  test('returns empty arrays when there is no data', async () => {
    const { body } = await request(app).get('/api/subscriptions/summary');
    expect(body.byCurrency).toEqual([]);
  });
});

const Subscription = require('../models/Subscription');
const { HttpError, asyncHandler } = require('../middleware/errorHandler');
const { addCycle, CYCLES_PER_MONTH } = require('../utils/cost');

// Only these fields may be written by clients (prevents mass-assignment of _id, timestamps, etc.).
const WRITABLE = ['name', 'amount', 'currency', 'billingCycle', 'category', 'nextRenewal', 'active', 'notes'];
const pick = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};
  return Object.fromEntries(WRITABLE.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
};
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORTS = { nextRenewal: { nextRenewal: 1 }, name: { name: 1 }, amount: { amount: -1 }, newest: { createdAt: -1 } };

exports.list = asyncHandler(async (req, res) => {
  const { category, active, q, upcomingDays, sort = 'nextRenewal' } = req.query;
  const filter = { userId: req.user._id };
  if (category) filter.category = category;
  if (active === 'true' || active === 'false') filter.active = active === 'true';
  if (q) filter.name = { $regex: escapeRegex(String(q).slice(0, 80)), $options: 'i' };
  if (upcomingDays !== undefined) {
    const days = Number(upcomingDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) throw new HttpError(400, 'upcomingDays must be an integer between 1 and 365');
    filter.nextRenewal = { $lte: new Date(Date.now() + days * 86400000) };
    filter.active = true;
  }
  const items = await Subscription.find(filter).sort(SORTS[sort] || SORTS.nextRenewal);
  res.json(items);
});

exports.getOne = asyncHandler(async (req, res) => {
  const item = await Subscription.findOne({ _id: req.params.id, userId: req.user._id });
  if (!item) throw new HttpError(404, 'Subscription not found');
  res.json(item);
});

exports.create = asyncHandler(async (req, res) => {
  const item = await Subscription.create({ ...pick(req.body), userId: req.user._id });
  res.status(201).json(item);
});

exports.update = asyncHandler(async (req, res) => {
  const item = await Subscription.findOne({ _id: req.params.id, userId: req.user._id });
  if (!item) throw new HttpError(404, 'Subscription not found');
  item.set(pick(req.body));
  await item.save(); // save() runs full schema validation
  res.json(item);
});

exports.remove = asyncHandler(async (req, res) => {
  const item = await Subscription.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!item) throw new HttpError(404, 'Subscription not found');
  res.status(204).end();
});

// Move nextRenewal forward by one billing cycle (user just paid).
exports.renew = asyncHandler(async (req, res) => {
  const item = await Subscription.findOne({ _id: req.params.id, userId: req.user._id });
  if (!item) throw new HttpError(404, 'Subscription not found');
  if (!item.active) throw new HttpError(409, 'Cannot renew a paused subscription');
  item.nextRenewal = addCycle(item.nextRenewal, item.billingCycle);
  await item.save();
  res.json(item);
});

// Monthly-equivalent spend for active subscriptions, via a single aggregation.
// Totals are grouped by currency because we deliberately do not convert exchange rates.
exports.summary = asyncHandler(async (req, res) => {
  const factor = {
    $switch: {
      branches: Object.entries(CYCLES_PER_MONTH).map(([cycle, f]) => ({ case: { $eq: ['$billingCycle', cycle] }, then: f })),
      default: 1,
    },
  };
  const [result] = await Subscription.aggregate([
    { $match: { userId: req.user._id, active: true } },
    { $addFields: { monthly: { $multiply: ['$amount', factor] } } },
    {
      $facet: {
        byCurrency: [
          { $group: { _id: '$currency', monthly: { $sum: '$monthly' }, count: { $sum: 1 } } },
          { $project: { _id: 0, currency: '$_id', count: 1, monthly: { $round: ['$monthly', 2] }, yearly: { $round: [{ $multiply: ['$monthly', 12] }, 2] } } },
          { $sort: { currency: 1 } },
        ],
        byCategory: [
          { $group: { _id: { currency: '$currency', category: '$category' }, monthly: { $sum: '$monthly' } } },
          { $project: { _id: 0, currency: '$_id.currency', category: '$_id.category', monthly: { $round: ['$monthly', 2] } } },
          { $sort: { currency: 1, monthly: -1 } },
        ],
      },
    },
  ]);
  res.json(result);
});

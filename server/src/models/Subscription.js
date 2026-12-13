const mongoose = require('mongoose');
const { BILLING_CYCLES, monthlyCost } = require('../utils/cost');

const CATEGORIES = ['entertainment', 'productivity', 'utilities', 'health', 'education', 'other'];
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

const subscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      immutable: true,
    },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [80, 'Name must be 80 characters or fewer'],
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0, 'Amount cannot be negative'],
    },
    currency: { type: String, enum: { values: CURRENCIES, message: 'Unsupported currency' }, default: 'INR' },
    billingCycle: {
      type: String,
      enum: { values: BILLING_CYCLES, message: 'Billing cycle must be weekly, monthly, quarterly or yearly' },
      default: 'monthly',
    },
    category: { type: String, enum: { values: CATEGORIES, message: 'Unknown category' }, default: 'other' },
    nextRenewal: { type: Date, required: [true, 'Next renewal date is required'] },
    active: { type: Boolean, default: true },
    notes: { type: String, trim: true, maxlength: [300, 'Notes must be 300 characters or fewer'], default: '' },
  },
  { timestamps: true }
);

subscriptionSchema.index({ active: 1, nextRenewal: 1 });
subscriptionSchema.index({ userId: 1, active: 1, nextRenewal: 1 });

subscriptionSchema.virtual('monthlyCost').get(function () {
  return monthlyCost(this.amount, this.billingCycle);
});

subscriptionSchema.set('toJSON', {
  virtuals: true,
  versionKey: false,
  transform: (_d, ret) => {
    delete ret.id;
    delete ret.userId;
    return ret;
  },
});

module.exports = mongoose.model('Subscription', subscriptionSchema);
module.exports.CATEGORIES = CATEGORIES;
module.exports.CURRENCIES = CURRENCIES;

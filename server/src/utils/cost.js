/**
 * Pure helpers for billing-cycle maths. Kept free of Mongo/Express so they are
 * trivially unit-testable.
 */

// How many billing periods fit in one month (average month = 52/12 weeks).
const CYCLES_PER_MONTH = {
  weekly: 52 / 12,
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
};

const BILLING_CYCLES = Object.keys(CYCLES_PER_MONTH);

/** Normalise any billing cycle to a monthly cost, rounded to 2 decimals. */
function monthlyCost(amount, billingCycle) {
  const factor = CYCLES_PER_MONTH[billingCycle];
  if (factor === undefined) throw new Error(`Unknown billing cycle: ${billingCycle}`);
  return Math.round(amount * factor * 100) / 100;
}

function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  // Clamp so Jan 31 + 1 month => Feb 28/29, not Mar 3.
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

/** Return the renewal date one billing cycle after `date`. */
function addCycle(date, billingCycle) {
  switch (billingCycle) {
    case 'weekly': {
      const d = new Date(date);
      d.setUTCDate(d.getUTCDate() + 7);
      return d;
    }
    case 'monthly':
      return addMonths(date, 1);
    case 'quarterly':
      return addMonths(date, 3);
    case 'yearly':
      return addMonths(date, 12);
    default:
      throw new Error(`Unknown billing cycle: ${billingCycle}`);
  }
}

module.exports = { CYCLES_PER_MONTH, BILLING_CYCLES, monthlyCost, addCycle };

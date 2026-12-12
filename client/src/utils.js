export const CATEGORIES = ['entertainment', 'productivity', 'utilities', 'health', 'education', 'other'];
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];
export const CYCLES = ['weekly', 'monthly', 'quarterly', 'yearly'];

export const money = (amount, currency) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const daysUntil = (iso) => {
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((new Date(iso).getTime() - todayUtc) / 86400000);
};

export const renewalLabel = (iso) => {
  const d = daysUntil(iso);
  if (d < 0) return `Overdue by ${-d} day${d === -1 ? '' : 's'}`;
  if (d === 0) return 'Renews today';
  if (d === 1) return 'Renews tomorrow';
  return `Renews in ${d} days`;
};

const { monthlyCost, addCycle } = require('../src/utils/cost');

describe('monthlyCost', () => {
  test('normalises each billing cycle to a monthly amount', () => {
    expect(monthlyCost(100, 'monthly')).toBe(100);
    expect(monthlyCost(1200, 'yearly')).toBe(100);
    expect(monthlyCost(300, 'quarterly')).toBe(100);
    expect(monthlyCost(10, 'weekly')).toBe(43.33);
  });
  test('throws on unknown cycle', () => {
    expect(() => monthlyCost(10, 'daily')).toThrow();
  });
});

describe('addCycle', () => {
  const iso = (d) => d.toISOString().slice(0, 10);
  test('adds a week', () => expect(iso(addCycle('2026-01-01', 'weekly'))).toBe('2026-01-08'));
  test('adds a month', () => expect(iso(addCycle('2026-01-15', 'monthly'))).toBe('2026-02-15'));
  test('clamps month end (Jan 31 -> Feb 28)', () => expect(iso(addCycle('2026-01-31', 'monthly'))).toBe('2026-02-28'));
  test('handles leap-year clamp', () => expect(iso(addCycle('2028-01-31', 'monthly'))).toBe('2028-02-29'));
  test('adds a quarter across year end', () => expect(iso(addCycle('2026-11-30', 'quarterly'))).toBe('2027-02-28'));
  test('adds a year', () => expect(iso(addCycle('2026-03-10', 'yearly'))).toBe('2027-03-10'));
});

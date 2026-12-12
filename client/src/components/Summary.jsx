import { money } from '../utils.js';

export default function Summary({ summary }) {
  if (!summary.byCurrency.length) {
    return <section className="summary empty">Add an active subscription to see what you spend each month.</section>;
  }
  return (
    <section className="summary" aria-label="Spending summary">
      {summary.byCurrency.map((row) => {
        const cats = summary.byCategory.filter((c) => c.currency === row.currency);
        return (
          <div className="total" key={row.currency}>
            <p className="total-amount">{money(row.monthly, row.currency)}<span> / month</span></p>
            <p className="total-sub">{money(row.yearly, row.currency)} a year across {row.count} active</p>
            <ul className="bars">
              {cats.map((c) => (
                <li key={c.category}>
                  <span>{c.category}</span>
                  <span className="bar"><i style={{ width: `${Math.max(4, (c.monthly / row.monthly) * 100)}%` }} /></span>
                  <span>{money(c.monthly, row.currency)}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

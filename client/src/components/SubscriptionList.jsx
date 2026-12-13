import { daysUntil, formatDate, money, renewalLabel } from '../utils.js';

export default function SubscriptionList({ items, hasLoaded, onEdit, onDelete, onRenew, onToggle }) {
  if (!hasLoaded) return <p className="empty" role="status">Could not load subscriptions.</p>;
  if (!items.length) return <p className="empty">No subscriptions match. Add one with the form, or clear the filters.</p>;
  return (
    <ul className="list">
      {items.map((s) => {
        const d = daysUntil(s.nextRenewal);
        const urgency = !s.active ? 'paused' : d <= 3 ? 'soon' : '';
        return (
          <li key={s._id} className={`item ${urgency}`}>
            <div className="item-main">
              <h3>{s.name}</h3>
              <p>{s.category} · {s.billingCycle}{s.notes ? ` · ${s.notes}` : ''}</p>
              <p className="when">{s.active ? `${renewalLabel(s.nextRenewal)} (${formatDate(s.nextRenewal)})` : 'Paused'}</p>
            </div>
            <div className="item-cost">
              <strong>{money(s.amount, s.currency)}</strong>
              <small>{money(s.monthlyCost, s.currency)} / mo</small>
            </div>
            <div className="item-actions">
              {s.active && <button className="primary small" onClick={() => onRenew(s)}>Mark paid</button>}
              <button className="ghost small" onClick={() => onToggle(s)}>{s.active ? 'Pause' : 'Resume'}</button>
              <button className="ghost small" onClick={() => onEdit(s)}>Edit</button>
              <button className="ghost small danger" onClick={() => onDelete(s)}>Delete</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

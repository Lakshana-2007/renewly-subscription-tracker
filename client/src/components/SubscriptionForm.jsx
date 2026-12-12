import { useEffect, useState } from 'react';
import { CATEGORIES, CURRENCIES, CYCLES } from '../utils.js';

const blank = { name: '', amount: '', currency: 'INR', billingCycle: 'monthly', category: 'entertainment', nextRenewal: '', notes: '' };

export default function SubscriptionForm({ editing, onSubmit, onCancel }) {
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setErrors({});
    setFormError('');
    setForm(editing ? { ...blank, ...editing, nextRenewal: editing.nextRenewal.slice(0, 10) } : blank);
  }, [editing]);

  const set = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  // Client-side checks give instant feedback; the server remains the source of truth.
  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = 'Enter a name';
    if (form.amount === '' || Number(form.amount) < 0 || Number.isNaN(Number(form.amount))) e.amount = 'Enter an amount of 0 or more';
    if (!form.nextRenewal) e.nextRenewal = 'Pick the next renewal date';
    return e;
  }

  async function submit(ev) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    setFormError('');
    try {
      await onSubmit({ ...form, amount: Number(form.amount) });
      if (!editing) setForm(blank);
    } catch (err) {
      setErrors(err.details || {});
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const field = (name, label, input) => (
    <label className={errors[name] ? 'field invalid' : 'field'}>
      <span>{label}</span>
      {input}
      {errors[name] && <em role="alert">{errors[name]}</em>}
    </label>
  );

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h2>{editing ? `Edit ${editing.name}` : 'Add a subscription'}</h2>
      {formError && !Object.keys(errors).length && <p className="banner" role="alert">{formError}</p>}
      {field('name', 'Name', <input name="name" value={form.name} onChange={set} maxLength={80} placeholder="Netflix" />)}
      <div className="row">
        {field('amount', 'Amount', <input name="amount" type="number" step="0.01" min="0" value={form.amount} onChange={set} />)}
        {field('currency', 'Currency', <select name="currency" value={form.currency} onChange={set}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>)}
      </div>
      <div className="row">
        {field('billingCycle', 'Billed', <select name="billingCycle" value={form.billingCycle} onChange={set}>{CYCLES.map((c) => <option key={c}>{c}</option>)}</select>)}
        {field('category', 'Category', <select name="category" value={form.category} onChange={set}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>)}
      </div>
      {field('nextRenewal', 'Next renewal', <input name="nextRenewal" type="date" value={form.nextRenewal} onChange={set} />)}
      {field('notes', 'Notes', <textarea name="notes" rows="2" maxLength={300} value={form.notes} onChange={set} />)}
      <div className="actions">
        <button className="primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add subscription'}</button>
        {editing && <button type="button" className="ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

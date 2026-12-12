import { CATEGORIES } from '../utils.js';

export default function Filters({ filters, onChange }) {
  const set = (e) => onChange({ ...filters, [e.target.name]: e.target.value });
  return (
    <div className="filters">
      <input name="q" value={filters.q} onChange={set} placeholder="Search by name" aria-label="Search by name" />
      <select name="category" value={filters.category} onChange={set} aria-label="Category">
        <option value="">All categories</option>
        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
      </select>
      <select name="active" value={filters.active} onChange={set} aria-label="Status">
        <option value="">Active and paused</option>
        <option value="true">Active only</option>
        <option value="false">Paused only</option>
      </select>
      <select name="sort" value={filters.sort} onChange={set} aria-label="Sort by">
        <option value="nextRenewal">Renews soonest</option>
        <option value="amount">Highest price</option>
        <option value="name">Name</option>
        <option value="newest">Recently added</option>
      </select>
    </div>
  );
}

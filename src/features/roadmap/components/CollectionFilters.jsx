import { useId } from 'react';
import { Filter } from 'lucide-react';

export function CollectionFilters({ label, values, onChange, projects, roles, statuses }) {
  const id = useId();
  const active = Object.values(values).filter(Boolean).length;
  return <details className="mission-collection-filters">
    <summary><Filter size={15} aria-hidden="true" />Filters{active > 0 && <span>{active}</span>}</summary>
    <div className="mission-filter-fields" role="group" aria-label={`${label} filters`}>
      {[['project', 'Project', projects], ['role', 'Role', roles], ['status', 'Status', statuses]].map(([key, title, options]) => <div key={key}>
        <label htmlFor={`${id}-${key}`}>{title}</label>
        <select id={`${id}-${key}`} value={values[key]} onChange={event => onChange({ ...values, [key]: event.target.value })}>
          <option value="">All {title.toLowerCase()}s</option>
          {options.map(([value, text]) => <option value={value} key={value}>{text}</option>)}
        </select>
      </div>)}
      <button type="button" className="roadmap-team-button" disabled={!active} onClick={() => onChange({ project: '', role: '', status: '' })}>Clear filters</button>
    </div>
  </details>;
}

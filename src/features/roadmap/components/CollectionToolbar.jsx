import { useState } from 'react';
import { Search } from 'lucide-react';
import { EnterSearchInput } from '../../../components/common/EnterSearchInput.jsx';
import { FilterPopover } from '../../../components/common/FilterPopover.jsx';
import { FilterDateField } from '../../../components/common/FilterDateField.jsx';
import { dateFilterRange } from '../../../components/common/dateFilterRange.js';
import { ProjectFilterSelect } from '../../projects/components/ProjectsCollectionControls.jsx';
import './CollectionToolbar.css';
export function CollectionToolbar({ label, description, search, onSearch, fields, values, onApply, actionLabel = label }) {
  const [draft, setDraft] = useState(values);
  const { today, startMax, endMin, error } = dateFilterRange(draft.startDate, draft.endDate);
  const invalidDates = Boolean(error);
  return <div className="projects-controls roadmap-collection-toolbar" aria-label={label + ' controls'}>
    {description && <p className="collection-description">{description}</p>}
    <form className="projects-compact-search" role="search" onSubmit={event => event.preventDefault()}>
      <Search size={16} aria-hidden="true" />
      <EnterSearchInput type="search" aria-label={'Search ' + label} placeholder="Search" value={search} maxLength={100} onChange={event => onSearch(event.target.value)} />
    </form>
    <FilterPopover label={'Toggle ' + actionLabel + ' filters'} count={Object.values(values).filter(Boolean).length}
      onOpen={() => setDraft(values)} applyDisabled={invalidDates} note={error} onApply={() => { if (!invalidDates) onApply(draft); }} onClear={() => {
        const empty = Object.fromEntries(Object.keys(values).map(key => [key, ''])); setDraft(empty); onApply(empty);
      }}>
      {fields.map(({ key, label: title, options, type }) => type === 'date' ? <FilterDateField key={key} label={title} value={draft[key] || ''} min={key === 'endDate' ? endMin : undefined} max={key === 'startDate' ? startMax : today} onChange={value => setDraft(current => ({ ...current, [key]: value }))} /> : <ProjectFilterSelect multiple key={key} label={title} value={draft[key] || ''} options={options} onChange={value => setDraft(current => ({ ...current, [key]: value }))} />)}
    </FilterPopover>
  </div>;
}

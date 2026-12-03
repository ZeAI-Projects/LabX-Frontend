import { useState } from 'react';
import { Search } from 'lucide-react';
import { EnterSearchInput } from '../../../components/common/EnterSearchInput.jsx';
import { FilterPopover } from '../../../components/common/FilterPopover.jsx';
import { ProjectFilterSelect } from '../../projects/components/ProjectsCollectionControls.jsx';
import './CollectionToolbar.css';
export function CollectionToolbar({ label, description, search, onSearch, fields, values, onApply, actionLabel = label }) {
  const [draft, setDraft] = useState(values);
  return <div className="projects-controls roadmap-collection-toolbar" aria-label={label + ' controls'}>
    {description && <p className="collection-description">{description}</p>}
    <form className="projects-compact-search" role="search" onSubmit={event => event.preventDefault()}>
      <Search size={16} aria-hidden="true" />
      <EnterSearchInput type="search" aria-label={'Search ' + label} placeholder="Search" value={search} maxLength={100} onChange={event => onSearch(event.target.value)} />
    </form>
    <FilterPopover label={'Toggle ' + actionLabel + ' filters'} count={Object.values(values).filter(Boolean).length}
      onOpen={() => setDraft(values)} onApply={() => onApply(draft)} onClear={() => {
        const empty = Object.fromEntries(Object.keys(values).map(key => [key, ''])); setDraft(empty); onApply(empty);
      }}>
      {fields.map(({ key, label: title, options }) => <ProjectFilterSelect multiple key={key} label={title} value={draft[key] || ''} options={options} onChange={value => setDraft(current => ({ ...current, [key]: value }))} />)}
    </FilterPopover>
  </div>;
}

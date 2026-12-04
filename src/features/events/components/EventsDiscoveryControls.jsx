import { EnterSearchInput } from '../../../components/common/EnterSearchInput.jsx'
import { useState } from 'react'
import { FilterPopover } from '../../../components/common/FilterPopover.jsx'
import { FilterDateField } from '../../../components/common/FilterDateField.jsx'
import { dateFilterRange } from '../../../components/common/dateFilterRange.js'
import { Search } from 'lucide-react'
import { EVENT_CATEGORIES, EVENT_CITIES } from '../services/mock_events.js'
import './EventsDiscoveryControls.css'

export function EventsSearchField({ value, onChange, onSubmit, label = 'Search events', placeholder = 'Search events...' }) {
  return <form className="events-search-field" role="search" aria-label={`${label} form`} onSubmit={(event) => { event.preventDefault(); onSubmit?.() }}>
    <Search size={17} aria-hidden="true" />
    <EnterSearchInput type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
  </form>
}

export function EventFiltersDropdown({ filters, onChange, onClear }) {
 const [draft, setDraft] = useState(filters)
 const { today, startMax, endMin, error } = dateFilterRange(draft.dateFrom, draft.dateTo)
 const update = (key, value) => setDraft(current => ({ ...current, [key]: value }))
 const count = ['category','format','eligibility','fee','prizes','sponsored'].filter(key => filters[key] !== 'all').length + ['dateFrom','dateTo','location'].filter(key => filters[key]).length
 return <FilterPopover label="Filters" count={count} applyDisabled={Boolean(error)} note={error} onOpen={() => setDraft(filters)} onClear={() => { onClear(); setDraft({ ...filters, category:'all',format:'all',eligibility:'all',fee:'all',prizes:'all',sponsored:'all',dateFrom:'',dateTo:'',location:'',sort:'soonest' }) }} onApply={() => { if (error) return; for (const key of ['category','format','sort','location','dateFrom','dateTo','eligibility','fee','prizes','sponsored']) onChange(key,draft[key]) }}>

        <label className="events-field">Category<select aria-label="Category" value={draft.category} onChange={(event) => update('category', event.target.value)}><option value="all">All categories</option>{EVENT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
        <label className="events-field">Format<select aria-label="Format" value={draft.format} onChange={(event) => update('format', event.target.value)}><option value="all">All formats</option><option>Online</option><option>In person</option><option>Hybrid</option></select></label>
        <label className="events-field">Sort by<select aria-label="Sort by" value={draft.sort} onChange={(event) => update('sort', event.target.value)}><option value="soonest">Soonest first</option><option value="latest">Latest first</option></select></label>
        <label className="events-field">Location<select aria-label="Location" value={draft.location} onChange={(event) => update('location', event.target.value)}><option value="">All cities</option>{EVENT_CITIES.map((city) => <option key={city}>{city}</option>)}</select></label>
        <FilterDateField label="Start date" value={draft.dateFrom} max={startMax} onChange={value => update('dateFrom', value)} />
        <FilterDateField label="End date" value={draft.dateTo} min={endMin} max={today} onChange={value => update('dateTo', value)} />
        <label className="events-field">Eligibility<select aria-label="Eligibility" value={draft.eligibility} onChange={(event) => update('eligibility', event.target.value)}><option value="all">All eligibility</option><option value="eligible">Eligible for my role</option></select></label>
        <label className="events-field">Fee<select aria-label="Fee" value={draft.fee} onChange={(event) => update('fee', event.target.value)}><option value="all">Any fee</option><option value="free">Free</option><option value="paid">Paid</option></select></label>
        <label className="events-field">Prizes &amp; benefits<select aria-label="Prizes & benefits" value={draft.prizes} onChange={(event) => update('prizes', event.target.value)}><option value="all">Any benefits</option><option value="with-prizes">With prizes or benefits</option></select></label>
        <label className="events-field">Sponsorship<select aria-label="Sponsorship" value={draft.sponsored} onChange={(event) => update('sponsored', event.target.value)}><option value="all">All listings</option><option value="sponsored">Sponsored only</option><option value="organic">Not sponsored</option></select></label>

 </FilterPopover>
}

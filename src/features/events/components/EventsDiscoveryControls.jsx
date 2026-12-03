import { useState } from 'react'
import { FilterPopover } from '../../../components/common/FilterPopover.jsx'
import { Search } from 'lucide-react'
import { EVENT_CATEGORIES, EVENT_CITIES } from '../services/mock_events.js'
import './EventsDiscoveryControls.css'

const FILTER_DEFAULTS = { category: 'all', format: 'all', eligibility: 'all', fee: 'all', prizes: 'all', sponsored: 'all', dateFrom: '', dateTo: '', location: '', sort: 'soonest' }

export function EventsSearchField({ value, onChange, onSubmit, label = 'Search events', placeholder = 'Search events…' }) {
  return <form className="events-search-field" role="search" aria-label={`${label} form`} onSubmit={(event) => { event.preventDefault(); onSubmit?.() }}>
    <Search size={19} aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
  </form>
}

export function EventFiltersDropdown({ filters, onChange, onClear }) {
  const [draft, setDraft] = useState(filters)
  const changeDraft = (key, value) => setDraft(current => ({ ...current, [key]: value }))
  const count = ['category', 'format', 'eligibility', 'fee', 'prizes', 'sponsored'].filter(key => filters[key] !== 'all').length
    + Number(Boolean(filters.dateFrom || filters.dateTo)) + Number(Boolean(filters.location))
  return <FilterPopover label="Filters" count={count} onOpen={() => setDraft(filters)}
    onClear={() => { setDraft(current => ({ ...current, ...FILTER_DEFAULTS })); onClear() }}
    onApply={() => { for (const key of Object.keys(FILTER_DEFAULTS)) onChange(key, draft[key]) }}>
        <label className="events-field">Category<select aria-label="Category" value={draft.category} onChange={(event) => changeDraft('category', event.target.value)}><option value="all">All categories</option>{EVENT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
        <label className="events-field">Format<select aria-label="Format" value={draft.format} onChange={(event) => changeDraft('format', event.target.value)}><option value="all">All formats</option><option>Online</option><option>In person</option><option>Hybrid</option></select></label>
        <label className="events-field">Sort by<select aria-label="Sort by" value={draft.sort} onChange={(event) => changeDraft('sort', event.target.value)}><option value="soonest">Soonest first</option><option value="latest">Latest first</option></select></label>
        <label className="events-field">Location<select aria-label="Location" value={draft.location} onChange={(event) => changeDraft('location', event.target.value)}><option value="">All cities</option>{EVENT_CITIES.map((city) => <option key={city}>{city}</option>)}</select></label>
        <label className="events-field">Date (IST)<input type="date" aria-label="Event date" value={draft.dateFrom} onChange={(event) => setDraft(current => ({ ...current, dateFrom: event.target.value, dateTo: event.target.value }))} /></label>
        <label className="events-field">Eligibility<select aria-label="Eligibility" value={draft.eligibility} onChange={(event) => changeDraft('eligibility', event.target.value)}><option value="all">All eligibility</option><option value="eligible">Eligible for my role</option></select></label>
        <label className="events-field">Fee<select aria-label="Fee" value={draft.fee} onChange={(event) => changeDraft('fee', event.target.value)}><option value="all">Any fee</option><option value="free">Free</option><option value="paid">Paid</option></select></label>
        <label className="events-field">Prizes &amp; benefits<select aria-label="Prizes & benefits" value={draft.prizes} onChange={(event) => changeDraft('prizes', event.target.value)}><option value="all">Any benefits</option><option value="with-prizes">With prizes or benefits</option></select></label>
        <label className="events-field">Sponsorship<select aria-label="Sponsorship" value={draft.sponsored} onChange={(event) => changeDraft('sponsored', event.target.value)}><option value="all">All listings</option><option value="sponsored">Sponsored only</option><option value="organic">Not sponsored</option></select></label>

  </FilterPopover>
}

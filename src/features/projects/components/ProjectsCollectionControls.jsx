import { showFloatingOptions } from '../../../components/common/floating_options.js'
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowDownUp, ArrowUp, Check, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';
import { paginationItems } from '../services/project_list.js';

export function ProjectsPagination({ total, from, to, page, pages, onPageChange, itemLabel = 'roadmaps', label = 'Projects pagination' }) {
  return <div className="projects-grid-pagination">
    <p>Showing <strong>{from}–{to}</strong> of <strong>{total}</strong> {itemLabel}</p>
    <nav aria-label={label}>
      <button type="button" className="projects-page-button" aria-label="First page" disabled={page === 1} onClick={() => onPageChange(1)}><ChevronFirst size={16} aria-hidden="true" /></button>
      <button type="button" className="projects-page-button" aria-label="Previous page" disabled={page === 1} onClick={() => onPageChange(page - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
      {paginationItems(page, pages).map((value) => typeof value === 'number'
        ? <button type="button" className="projects-page-button projects-page-button--number" key={value} aria-label={`Page ${value}`} aria-current={page === value ? 'page' : undefined} onClick={() => onPageChange(value)}>{value}</button>
        : <span className="projects-page-gap" key={value} aria-hidden="true">…</span>)}
      <button type="button" className="projects-page-button" aria-label="Next page" disabled={page === pages} onClick={() => onPageChange(page + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
      <button type="button" className="projects-page-button" aria-label="Last page" disabled={page === pages} onClick={() => onPageChange(pages)}><ChevronLast size={16} aria-hidden="true" /></button>
    </nav>
  </div>;
}

export function SortHeading({ label, ascending, descending, sort, onSort }) {
  const direction = sort === ascending ? 'ascending' : sort === descending ? 'descending' : 'none';
  const Icon = direction === 'ascending' ? ArrowUp : direction === 'descending' ? ArrowDown : ArrowDownUp;
  return <button type="button" className="projects-table__sort" aria-label={`Sort by ${label}`} onClick={() => onSort(direction === 'ascending' ? descending : ascending)}>
    <span className="grid-sort-label" title={label}>{label}</span><Icon size={13} aria-hidden="true" />
  </button>;
}

export function SortColumn({ field, label, sort, onSort, accessory }) {
  const ascending = field + '-asc';
  const descending = field + '-desc';
  return <th scope="col" aria-sort={sort === ascending ? 'ascending' : sort === descending ? 'descending' : 'none'}>{accessory ? <span className="allocation-sort-heading"><SortHeading label={label} ascending={ascending} descending={descending} sort={sort} onSort={onSort} />{accessory}</span> : <SortHeading label={label} ascending={ascending} descending={descending} sort={sort} onSort={onSort} />}</th>;
}

export function ProjectFilterSelect({ label, value, options, onChange, multiple = false }) {
  const id = useId();
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const optionRefs = useRef([]);
  const [open, setOpen] = useState(false);
  const selectedValues = String(value || '').split('|').filter(Boolean);
  const selectedIndex = Math.max(0, options.findIndex(([optionValue]) => (multiple ? selectedValues.includes(optionValue) : optionValue === value)));
  const [activeIndex, setActiveIndex] = useState(selectedIndex);

  useEffect(() => {
    if (!open) return undefined;
    optionRefs.current[activeIndex]?.focus();
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('click', closeOutside);
    return () => document.removeEventListener('click', closeOutside);
  }, [activeIndex, open]);

  const close = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  };
  const choose = (optionValue) => {
    if (multiple) { onChange(!optionValue ? '' : selectedValues.includes(optionValue) ? selectedValues.filter(item => item !== optionValue).join('|') : [...selectedValues, optionValue].join('|')); }
    else { onChange(optionValue); close(true); }
  };
  const moveFocus = (index) => {
    const next = Math.max(0, Math.min(options.length - 1, index));
    setActiveIndex(next);
    optionRefs.current[next]?.focus();
  };
  const selectedLabel = multiple && selectedValues.length ? options.filter(([key]) => selectedValues.includes(key)).map(([, title]) => title).join(', ') : options.find(([optionValue]) => optionValue === value)?.[1] || options[0][1];

  return <div className="projects-filter-select" ref={rootRef}>
    <span className="projects-filter-label" id={`${id}-label`}>{label}</span>
    <button ref={buttonRef} type="button" className="projects-filter-select__trigger" role="combobox" aria-label={label} aria-expanded={open} aria-controls={`${id}-options`} aria-haspopup="listbox" onClick={() => { setActiveIndex(selectedIndex); setOpen((current) => !current); }} onKeyDown={(event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(selectedIndex);
        setOpen(true);
      }
    }}>
      <span id={`${id}-value`}>{selectedLabel}</span><span className="projects-filter-select__chevron" aria-hidden="true" />
    </button>
    {open && <div id={`${id}-options`} className="projects-filter-select__options" popover="manual" ref={showFloatingOptions} role="listbox" aria-multiselectable={multiple || undefined} aria-labelledby={`${id}-label`} onKeyDown={(event) => {
      if (event.key === 'Escape') { event.preventDefault(); close(true); }
      else if (event.key === 'ArrowDown') { event.preventDefault(); moveFocus(activeIndex + 1); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); moveFocus(activeIndex - 1); }
      else if (event.key === 'Home') { event.preventDefault(); moveFocus(0); }
      else if (event.key === 'End') { event.preventDefault(); moveFocus(options.length - 1); }
      else if (event.key === 'Tab') close();
    }}>{options.map(([optionValue, optionLabel], index) => <button ref={(element) => { optionRefs.current[index] = element; }} key={optionValue} type="button" role="option" aria-selected={multiple ? optionValue ? selectedValues.includes(optionValue) : !selectedValues.length : value === optionValue} tabIndex={activeIndex === index ? 0 : -1} onClick={() => choose(optionValue)} title={optionLabel}><span className="projects-filter-option-label">{optionLabel}</span>{(multiple ? (optionValue ? selectedValues.includes(optionValue) : !selectedValues.length) : value === optionValue) && <Check size={12} className="projects-filter-tick" aria-hidden="true" />}</button>)}</div>}
  </div>;
}

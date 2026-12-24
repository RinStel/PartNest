type Filter<T extends string> = { value: T; label: string; count: number };

/** A single view of the same list; switching filters never mutates its records. */
export function ListFilters<T extends string>({ label, options, value, onChange }: {
  label: string; options: Filter<T>[]; value: T; onChange: (next: T) => void;
}) {
  return <div className="pn-list-filters" role="group" aria-label={label}>
    {options.map((option) => <button type="button" key={option.value} aria-pressed={value === option.value}
      onClick={() => onChange(option.value)}>{option.label}<span>{option.count}</span></button>)}
  </div>;
}

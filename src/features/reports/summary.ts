/** Plain-language text for the filters a report was worked out with (the API's echo). */
import { allLabel, FILTERS, optionsOf, words, type FilterKey, type ReportDef } from './catalogue';
import { formatDay } from './format';

export const valueText = (value: unknown): string => {
  if (Array.isArray(value)) return value.map((v) => valueText(v)).join(', ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string' && /^[A-Z][A-Z_]*$/.test(value)) return words(value);
  return String(value);
};

/** Values the API fills in by default; they say nothing about the filters chosen. */
const DEFAULTS: Partial<Record<FilterKey, unknown>> = {
  basis: 'transaction',
  level: 'product',
  mode: 'snapshot',
  section: 'all',
};

/** A filter value in words: the option's label, or the default choice's label. */
export function filterValueText(def: ReportDef, key: FilterKey, value: unknown): string {
  const spec = FILTERS[key];
  if (spec.kind === 'select') {
    const raw = Array.isArray(value) ? value.join(',') : String(value);
    const option = optionsOf(def, key).find((o) => o.value === raw);
    if (option !== undefined) return option.label;
    return DEFAULTS[key] === value ? allLabel(def, key) : valueText(value);
  }
  if (spec.kind === 'checkbox') return value === true ? 'Yes' : 'No';
  if (spec.kind === 'lookup') return 'Selected';
  return valueText(value);
}

/**
 * One line that says which data the report covers ("1 Nov 2026 – 7 Nov 2026 · Status: …"),
 * from the API's echo: only this report's filters, and only those not at their default.
 */
export function filterSummary(def: ReportDef, echo: Record<string, unknown>): string {
  const parts: string[] = [];
  const from = typeof echo.from === 'string' ? echo.from : null;
  const to = typeof echo.to === 'string' ? echo.to : null;
  parts.push(
    from !== null && to !== null
      ? `${formatDay(from)} – ${formatDay(to)} (India time)`
      : 'Current stock',
  );
  for (const key of def.filters) {
    const value = echo[key];
    if (value === undefined || value === null || value === '') continue;
    const spec = FILTERS[key];
    if (spec.kind === 'checkbox' && value === spec.defaultValue) continue;
    if (DEFAULTS[key] === value) continue;
    parts.push(`${spec.label}: ${filterValueText(def, key, value)}`);
  }
  return parts.join(' · ');
}

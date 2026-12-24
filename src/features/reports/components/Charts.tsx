import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';

/**
 * Charts without a chart library: plain CSS bars. Every number is also written out as text (or
 * in a table), and the bars themselves are hidden from screen readers.
 */
export type Bar = { label: string; value: number; display: string; href?: string };

const widthOf = (value: number, max: number): string =>
  max <= 0 || value <= 0 ? '0%' : `${Math.max(2, Math.round((value / max) * 100))}%`;

/** Horizontal bars, one per line, with the label and the value as text. */
export function BarList({ title, bars, note }: { title: string; bars: Bar[]; note?: ReactNode }) {
  const id = useId();
  const max = Math.max(0, ...bars.map((bar) => bar.value));
  return (
    <figure aria-labelledby={id} className="m-0">
      <figcaption id={id} className="mb-3 text-sm font-medium text-ink-900">
        {title}
      </figcaption>
      <ul className="space-y-2">
        {bars.map((bar, index) => (
          <li key={`${bar.label}-${index}`} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              {bar.href !== undefined ? (
                <Link to={bar.href} className="min-w-0 break-words text-wine-700">
                  {bar.label}
                </Link>
              ) : (
                <span className="min-w-0 break-words">{bar.label}</span>
              )}
              <span className="shrink-0 tabular-nums text-ink-900">{bar.display}</span>
            </div>
            <div
              aria-hidden="true"
              className="mt-1 h-2 rounded-sm bg-blush-100 print:border print:border-line-400"
            >
              <div
                className="h-2 rounded-sm bg-wine-700 print:bg-ink-900"
                style={{ width: widthOf(bar.value, max) }}
              />
            </div>
          </li>
        ))}
      </ul>
      {note !== undefined && <p className="mt-2 text-xs text-ink-600">{note}</p>}
    </figure>
  );
}

/**
 * Columns over time (the dashboard's 30-day trend). The columns are decoration; a one-line
 * summary is read out and the daily figures are in a table under "Show daily figures".
 */
export function ColumnChart({
  title,
  summary,
  bars,
  columns,
}: {
  title: string;
  summary: string;
  bars: Bar[];
  /** Headings of the table: the label column and the value column. */
  columns: [string, string];
}) {
  const id = useId();
  const max = Math.max(0, ...bars.map((bar) => bar.value));
  return (
    <figure aria-labelledby={id} className="m-0">
      <figcaption id={id} className="text-sm font-medium text-ink-900">
        {title}
        <span className="mt-1 block text-xs font-normal text-ink-600">{summary}</span>
      </figcaption>
      <div aria-hidden="true" className="mt-3 flex h-28 items-end gap-px border-b border-line-200">
        {bars.map((bar, index) => (
          <div
            key={`${bar.label}-${index}`}
            title={`${bar.label}: ${bar.display}`}
            className="flex-1 rounded-t-sm bg-wine-700/80"
            style={{ height: widthOf(bar.value, max) }}
          />
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-wine-700">Show daily figures</summary>
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table aria-label={title} className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4 font-medium text-ink-600">{columns[0]}</th>
                <th className="py-1 text-right font-medium text-ink-600">{columns[1]}</th>
              </tr>
            </thead>
            <tbody>
              {bars.map((bar, index) => (
                <tr key={`${bar.label}-${index}`}>
                  <td className="py-1 pr-4">{bar.label}</td>
                  <td className="py-1 text-right tabular-nums">{bar.display}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

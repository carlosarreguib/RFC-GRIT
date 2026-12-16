import type { Fmt } from "@/lib/view/format";

export interface MonthTableRow {
  label: string;
  /** shown in a narrower column in front of the label (category) */
  group?: string;
  /** 12 values, Jan..Dec */
  months: number[];
  total: number;
  /** extra read-only cells after the total */
  extra?: Array<string | number>;
  strong?: boolean;
}

/**
 * Calendar table: current month with a red border, future months shaded (forecast), zeros dimmed.
 * `currentMonth` is `YYYY-MM-01`.
 */
export function MonthTable({
  year,
  currentMonth,
  rows,
  f,
  labelHeader,
  totalHeader,
  groupHeader,
  extraHeaders,
  decimals,
  testId,
}: {
  year: number;
  currentMonth: string;
  rows: MonthTableRow[];
  f: Fmt;
  labelHeader: string;
  totalHeader: string;
  groupHeader?: string;
  extraHeaders?: string[];
  decimals?: number;
  testId?: string;
}) {
  const cy = Number(currentMonth.slice(0, 4));
  const cm = Number(currentMonth.slice(5, 7));
  /** -1 past, 0 current, 1 future */
  const phase = (m: number) => (year < cy ? -1 : year > cy ? 1 : m < cm ? -1 : m === cm ? 0 : 1);
  const cell = (m: number) => {
    const p = phase(m);
    return p === 0 ? "border-x-2 border-x-red-500" : p === 1 ? "bg-sky-500/8" : "";
  };

  return (
    <div tabIndex={0} className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm" data-testid={testId}>
        <thead className="bg-muted text-xs">
          <tr>
            {groupHeader && <th className="p-1.5 text-left font-medium">{groupHeader}</th>}
            <th className="p-1.5 text-left font-medium">{labelHeader}</th>
            {Array.from({ length: 12 }, (_, i) => (
              <th
                key={i}
                className={`p-1.5 text-right font-medium ${cell(i + 1)} ${phase(i + 1) === 0 ? "border-t-2 border-t-red-500" : ""}`}
                aria-current={phase(i + 1) === 0 ? "date" : undefined}
              >
                {f.monthShort(year, i + 1)}
              </th>
            ))}
            <th className="p-1.5 text-right font-medium">{totalHeader}</th>
            {extraHeaders?.map((h) => (
              <th key={h} className="p-1.5 text-right font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, idx) => (
            <tr
              key={`${r.group ?? ""}-${r.label}-${idx}`}
              className={`border-t tabular-nums ${r.strong ? "bg-muted/40 font-semibold" : ""}`}
            >
              {groupHeader && (
                <td className="text-muted-foreground p-1.5 text-xs">{r.group ?? ""}</td>
              )}
              <td className="p-1.5 whitespace-nowrap">{r.label}</td>
              {r.months.map((v, i) => (
                <td
                  key={i}
                  className={`p-1.5 text-right ${cell(i + 1)} ${idx === rows.length - 1 && phase(i + 1) === 0 ? "border-b-2 border-b-red-500" : ""} ${v === 0 ? "text-muted-foreground" : ""}`}
                >
                  {decimals === undefined ? f.nMax(v, 1) : f.n(v, decimals)}
                </td>
              ))}
              <td className="p-1.5 text-right font-medium">
                {decimals === undefined ? f.nMax(r.total, 1) : f.n(r.total, decimals)}
              </td>
              {r.extra?.map((e, i) => (
                <td key={i} className="p-1.5 text-right">
                  {typeof e === "number" ? f.n(e, 1) : e}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useLocale } from "next-intl";
import { formatNumber, type GridLocale } from "@/components/grid/parsers";

/** Fixed categorical order (never cycled); marks use the series colour, text uses neutral tokens. */
const SERIES = ["var(--viz-1)", "var(--viz-2)", "var(--viz-3)", "var(--viz-4)"] as const;

const axis = { fontSize: 11, fill: "var(--viz-text)" } as const;
const grid = <CartesianGrid stroke="var(--viz-grid)" vertical={false} />;

/** decimals shown per unit: t keep 1, €/kg 2; k€ and tCO2eq are whole numbers */
const dec = (unit: string) => (unit === "t" ? 1 : unit === "€/kg" ? 2 : 0);

function useNum() {
  const locale = useLocale() as GridLocale;
  return (v: unknown, d = 1) =>
    typeof v === "number" ? formatNumber(v, locale, d) : String(v ?? "");
}

const tooltipStyle = {
  contentStyle: {
    background: "var(--popover)",
    color: "var(--popover-foreground)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    fontSize: 12,
  },
  cursor: { fill: "var(--viz-grid)" },
} as const;

export interface SeriesDef {
  key: string;
  name: string;
}

/** Monthly grouped columns (≤ 24 px, 4 px rounded data-end, 2 px gap between neighbours). */
export function MonthlyBars({
  data,
  series,
  unit,
  height = 260,
}: {
  data: Array<Record<string, string | number>>;
  series: SeriesDef[];
  unit: string;
  height?: number;
}) {
  const num = useNum();
  return (
    <div style={{ height }} role="img" aria-label={series.map((s) => s.name).join(", ")}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          {grid}
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis
            tick={axis}
            axisLine={false}
            tickLine={false}
            width={48}
            tickFormatter={(v) => num(v, 0)}
          />
          <Tooltip {...tooltipStyle} formatter={(v) => `${num(v, dec(unit))} ${unit}`} />
          {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />}
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.name}
              fill={SERIES[i]}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked horizontal bars, one hue, value at the tip. */
export function RankedBars({
  data,
  unit,
  height = 320,
}: {
  data: Array<{ name: string; value: number }>;
  unit: string;
  height?: number;
}) {
  const num = useNum();
  return (
    <div style={{ height }} role="img" aria-label={data.map((d) => d.name).join(", ")}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }}>
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            tick={axis}
            axisLine={false}
            tickLine={false}
            width={120}
            interval={0}
          />
          <Tooltip {...tooltipStyle} formatter={(v) => `${num(v, dec(unit))} ${unit}`} />
          <Bar
            dataKey="value"
            fill="var(--viz-1)"
            radius={[0, 4, 4, 0]}
            maxBarSize={18}
            label={{
              position: "right",
              fontSize: 11,
              fill: "var(--viz-text)",
              formatter: (v: unknown) => num(v, dec(unit)),
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 2 px lines over months, optional dashed reference line (limit / zero), one axis. */
export function MonthlyLines({
  data,
  series,
  unit,
  reference,
  height = 260,
}: {
  data: Array<Record<string, string | number | null>>;
  series: SeriesDef[];
  unit: string;
  reference?: { y: number; label: string };
  height?: number;
}) {
  const num = useNum();
  return (
    <div style={{ height }} role="img" aria-label={series.map((s) => s.name).join(", ")}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          {grid}
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis
            tick={axis}
            axisLine={false}
            tickLine={false}
            width={52}
            tickFormatter={(v) => num(v, 0)}
          />
          <Tooltip
            {...tooltipStyle}
            cursor={{ stroke: "var(--viz-grid)" }}
            formatter={(v) => `${num(v, dec(unit))} ${unit}`}
          />
          {series.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />}
          {reference && (
            <ReferenceLine
              y={reference.y}
              stroke="var(--viz-text)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              label={{
                value: reference.label,
                position: "insideTopRight",
                fontSize: 11,
                fill: "var(--viz-text)",
              }}
            />
          )}
          {series.map((s, i) => (
            <Line
              key={s.key}
              dataKey={s.key}
              name={s.name}
              stroke={SERIES[i]}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              dot={false}
              activeDot={{ r: 4, stroke: "var(--viz-surface)", strokeWidth: 2 }}
              connectNulls={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

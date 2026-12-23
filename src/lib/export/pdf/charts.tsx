import { G, Line, Path, Rect, Svg, Text as SvgText } from "@react-pdf/renderer";
import { PDF, textWidth } from "./base";

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => n <= x) ?? 10;
  return step * p;
};

/** Left margin of a plot: room for the widest axis label (6 pt) so it never leaves the chart. */
const axisLeft = (labels: string[]) => Math.max(34, ...labels.map((l) => textWidth(l, 6) + 8));

/** Axis labels of the 3 gridlines; a label equal to the previous one is left out ("0, 1, 1"). */
const tickLabels = (values: number[], fmt: (v: number) => string) =>
  values.map((v, i, all) => (i > 0 && fmt(v) === fmt(all[i - 1]!) ? "" : fmt(v)));

/** Shortens a text with "…" until it fits `width` points at `size`. */
function fitText(text: string, width: number, size: number): string {
  if (textWidth(text, size) <= width) return text;
  let s = text;
  while (s.length > 1 && textWidth(`${s}…`, size) > width) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

export interface Legend {
  name: string;
  color: string;
}

function LegendRow({ items, x, y }: { items: Legend[]; x: number; y: number }) {
  // x offset of every entry = sum of the widths of the previous ones (no mutation during render)
  const width = (it: Legend) => 11 + textWidth(it.name, 7) + 12;
  return (
    <G>
      {items.map((it, i) => {
        const at = x + items.slice(0, i).reduce((a, p) => a + width(p), 0);
        return (
          <G key={it.name}>
            <Rect x={at} y={y} width={8} height={8} fill={it.color} rx={2} />
            <SvgText x={at + 11} y={y + 7} style={{ fontSize: 7 }} fill={PDF.muted}>
              {it.name}
            </SvgText>
          </G>
        );
      })}
    </G>
  );
}

/** Grouped columns per month; one baseline, hairline grid, values on the axis. */
export function BarsPdf({
  labels,
  series,
  width,
  height,
  fmt,
}: {
  labels: string[];
  series: Array<Legend & { values: number[] }>;
  width: number;
  height: number;
  fmt: (v: number) => string;
}) {
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const ticks = tickLabels(
    [0, 0.5, 1].map((g) => max * g),
    fmt,
  );
  const left = axisLeft(ticks);
  const bottom = 26;
  const top = 6;
  const plotW = width - left - 4;
  const plotH = height - bottom - top;
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const slot = plotW / Math.max(1, labels.length);
  const barW = Math.min(14, (slot - 4) / series.length);
  return (
    <Svg width={width} height={height}>
      {[0, 0.5, 1].map((g, gi) => (
        <G key={g}>
          <Line
            x1={left}
            x2={left + plotW}
            y1={y(max * g)}
            y2={y(max * g)}
            stroke={PDF.line}
            strokeWidth={0.5}
          />
          <SvgText
            x={left - 4}
            y={y(max * g) + 2}
            style={{ fontSize: 6 }}
            fill={PDF.muted}
            textAnchor="end"
          >
            {ticks[gi]}
          </SvgText>
        </G>
      ))}
      {labels.map((l, i) => {
        const x0 = left + i * slot + (slot - barW * series.length - (series.length - 1)) / 2;
        return (
          <G key={i}>
            {series.map((s, si) => {
              const v = s.values[i] ?? 0;
              return (
                <Rect
                  key={si}
                  x={x0 + si * (barW + 1)}
                  y={y(v)}
                  width={barW}
                  height={Math.max(0, top + plotH - y(v))}
                  fill={s.color}
                  rx={1.5}
                />
              );
            })}
            <SvgText
              x={left + i * slot + slot / 2}
              y={height - 14}
              style={{ fontSize: 6 }}
              fill={PDF.muted}
              textAnchor="middle"
            >
              {l}
            </SvgText>
          </G>
        );
      })}
      {series.length > 1 && <LegendRow items={series} x={left} y={height - 9} />}
    </Svg>
  );
}

/** 1.5 pt lines over months, optional dashed reference line. */
export function LinesPdf({
  labels,
  series,
  width,
  height,
  fmt,
  reference,
}: {
  labels: string[];
  series: Array<Legend & { values: Array<number | null> }>;
  width: number;
  height: number;
  fmt: (v: number) => string;
  reference?: { y: number; label: string };
}) {
  const bottom = 26;
  const top = 6;
  const all = series
    .flatMap((s) => s.values.filter((v): v is number => v !== null))
    .concat(reference ? [reference.y] : []);
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  const span = niceMax(hi - lo || 1);
  const max = lo + span;
  const ticks = tickLabels([lo, lo + (max - lo) / 2, max], fmt);
  const left = axisLeft(ticks);
  const plotW = width - left - 8;
  const plotH = height - bottom - top;
  const y = (v: number) => top + plotH - ((v - lo) / (max - lo)) * plotH;
  const x = (i: number) => left + (labels.length <= 1 ? 0 : (i / (labels.length - 1)) * plotW);
  return (
    <Svg width={width} height={height}>
      {[lo, lo + (max - lo) / 2, max].map((g, i) => (
        <G key={i}>
          <Line
            x1={left}
            x2={left + plotW}
            y1={y(g)}
            y2={y(g)}
            stroke={PDF.line}
            strokeWidth={0.5}
          />
          <SvgText
            x={left - 4}
            y={y(g) + 2}
            style={{ fontSize: 6 }}
            fill={PDF.muted}
            textAnchor="end"
          >
            {ticks[i]}
          </SvgText>
        </G>
      ))}
      {reference && (
        <G>
          <Line
            x1={left}
            x2={left + plotW}
            y1={y(reference.y)}
            y2={y(reference.y)}
            stroke={PDF.muted}
            strokeWidth={1}
            strokeDasharray="4 3"
          />
          <SvgText
            x={left + plotW}
            y={y(reference.y) - 2}
            style={{ fontSize: 6 }}
            fill={PDF.muted}
            textAnchor="end"
          >
            {reference.label}
          </SvgText>
        </G>
      )}
      {series.map((s, si) => {
        let d = "";
        let pen = false;
        s.values.forEach((v, i) => {
          if (v === null) {
            pen = false;
            return;
          }
          d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
          pen = true;
        });
        return <Path key={si} d={d.trim()} stroke={s.color} strokeWidth={1.5} fill="none" />;
      })}
      {labels.map((l, i) =>
        i % (plotW / Math.max(1, labels.length - 1) < 28 ? 2 : 1) === 0 ? (
          <SvgText
            key={i}
            x={x(i)}
            y={height - 14}
            style={{ fontSize: 6 }}
            fill={PDF.muted}
            textAnchor="middle"
          >
            {l}
          </SvgText>
        ) : null,
      )}
      {series.length > 1 && <LegendRow items={series} x={left} y={height - 9} />}
    </Svg>
  );
}

/** Ranked horizontal bars, one hue, the value at the tip. */
export function HBarsPdf({
  data,
  width,
  height,
  fmt,
}: {
  data: Array<{ name: string; value: number }>;
  width: number;
  height: number;
  fmt: (v: number) => string;
}) {
  const left = Math.min(200, width * 0.35);
  const right = Math.max(40, ...data.map((d) => textWidth(fmt(d.value), 7) + 8));
  const row = height / Math.max(1, data.length);
  const max = Math.max(1, ...data.map((d) => d.value));
  const plotW = width - left - right;
  return (
    <Svg width={width} height={height}>
      {data.map((d, i) => (
        <G key={d.name}>
          <SvgText
            x={left - 4}
            y={i * row + row / 2 + 2}
            style={{ fontSize: 7 }}
            fill={PDF.text}
            textAnchor="end"
          >
            {fitText(d.name, left - 8, 7)}
          </SvgText>
          <Rect
            x={left}
            y={i * row + row * 0.2}
            width={Math.max(1, (d.value / max) * plotW)}
            height={row * 0.6}
            fill={PDF.series[0]}
            rx={2}
          />
          <SvgText
            x={left + (d.value / max) * plotW + 4}
            y={i * row + row / 2 + 2}
            style={{ fontSize: 7 }}
            fill={PDF.muted}
          >
            {fmt(d.value)}
          </SvgText>
        </G>
      ))}
    </Svg>
  );
}

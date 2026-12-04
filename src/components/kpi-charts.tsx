"use client";
import { useId, useState } from "react";

/**
 * Small SVG charts for the KPI dashboards. Division colors are a validated categorical palette in fixed
 * order (blue, orange, aqua, yellow); several sit below 3:1 contrast on white, so every chart carries
 * direct value labels and a table view elsewhere on the page. Text always uses ink colors.
 */
export const divisionColor: Record<string, string> = { CLEANING: "#257de0", SECURITY: "#f47230", CATERING: "#00b894", MANAGEMENT: "#f2a600" };
const neutral = "#9aa5a1";
const fmt = (n: number, digits = 2) => n.toLocaleString("id-ID", { maximumFractionDigits: digits });

type Tip = { x: number; y: number; lines: string[] } | null;
function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div className="chart-tip" role="status" style={{ left: tip.x, top: tip.y }}>
      {tip.lines.map((l, i) => <div key={i} className={i === 0 ? "chart-tip-title" : undefined}>{l}</div>)}
    </div>
  );
}

/** Horizontal bars (one measure per row) with an optional reference line, direct labels and hover/focus tooltips. */
export function HBarChart({ title, rows, max, reference, referenceLabel, unit = "%", height = 30 }: {
  title: string; rows: { key: string; label: string; value: number | null; color?: string; detail?: string }[];
  max: number; reference?: number; referenceLabel?: string; unit?: string; height?: number;
}) {
  const [tip, setTip] = useState<Tip>(null);
  const labelW = 150, valueW = 64, width = 520, plot = width - labelW - valueW, gap = 8;
  // The reference label sits above the bars so it never collides with the value labels.
  const top = reference !== undefined ? 18 : 0;
  const x = (v: number) => labelW + (Math.max(0, Math.min(v, max)) / max) * plot;
  const h = top + rows.length * (height + gap) + 18;
  const show = (r: (typeof rows)[number], e: { currentTarget: Element }) => {
    const box = (e.currentTarget as SVGGraphicsElement).getBoundingClientRect(), host = (e.currentTarget.closest(".chart-box") as HTMLElement).getBoundingClientRect();
    setTip({ x: box.left - host.left + Math.min(box.width, 220), y: box.top - host.top, lines: [r.label, r.value === null ? "Belum ada data" : `${fmt(r.value)}${unit}`, ...(r.detail ? [r.detail] : [])] });
  };
  return (
    <figure className="chart-box" onMouseLeave={() => setTip(null)}>
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${width} ${h}`} role="img" aria-label={`${title}: ${rows.map((r) => `${r.label} ${r.value === null ? "belum ada data" : `${fmt(r.value)}${unit}`}`).join("; ")}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => <line key={t} x1={labelW + t * plot} x2={labelW + t * plot} y1={top} y2={h - 18} className="chart-grid" />)}
        {[0, 0.5, 1].map((t) => <text key={t} x={labelW + t * plot} y={h - 4} className="chart-axis" textAnchor={t === 0 ? "start" : t === 1 ? "end" : "middle"}>{fmt(max * t, 0)}{unit}</text>)}
        {rows.map((r, i) => {
          const y = top + i * (height + gap);
          const w = r.value === null ? 0 : Math.max(x(r.value) - labelW, 2);
          return (
            <g key={r.key} tabIndex={0} aria-label={`${r.label}: ${r.value === null ? "belum ada data" : `${fmt(r.value)}${unit}`}`} onMouseEnter={(e) => show(r, e)} onFocus={(e) => show(r, e)} onBlur={() => setTip(null)} className="chart-row">
              <rect x={0} y={y} width={width} height={height} fill="transparent" />
              <text x={labelW - 8} y={y + height / 2 + 4} textAnchor="end" className="chart-label">{r.label.length > 22 ? `${r.label.slice(0, 21)}…` : r.label}</text>
              {r.value === null
                ? <text x={labelW + 4} y={y + height / 2 + 4} className="chart-empty">Belum ada data</text>
                : <path d={`M${labelW},${y + 4} h${Math.max(w - 4, 0)} a4,4 0 0 1 4,4 v${height - 16} a4,4 0 0 1 -4,4 h-${Math.max(w - 4, 0)} z`} fill={r.color ?? divisionColor.CLEANING} />}
              {r.value !== null && <text x={labelW + plot + valueW - 2} y={y + height / 2 + 4} textAnchor="end" className="chart-value">{fmt(r.value)}{unit}</text>}
            </g>
          );
        })}
        {reference !== undefined && (
          <g aria-hidden="true">
            <line x1={x(reference)} x2={x(reference)} y1={top - 4} y2={h - 18} className="chart-ref" />
            <text x={x(reference) > labelW + plot * 0.6 ? x(reference) - 4 : x(reference) + 4} y={11} textAnchor={x(reference) > labelW + plot * 0.6 ? "end" : "start"} className="chart-ref-label">{referenceLabel ?? `Target ${fmt(reference)}${unit}`}</text>
          </g>
        )}
      </svg>
      <Tooltip tip={tip} />
    </figure>
  );
}

/** Lines over months (≤ 4 series) with a legend, end labels, a reference line and a crosshair tooltip. */
export function TrendChart({ title, months, series, min = 0, max = 100, reference, unit = "%" }: {
  title: string; months: string[]; series: { key: string; label: string; color: string; values: (number | null)[] }[];
  min?: number; max?: number; reference?: number; unit?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const width = 520, height = 220, left = 40, right = 112, top = 14, bottom = 28;
  const plotW = width - left - right, plotH = height - top - bottom;
  const x = (i: number) => left + (months.length <= 1 ? plotW / 2 : (i / (months.length - 1)) * plotW);
  const y = (v: number) => top + plotH - ((Math.max(min, Math.min(v, max)) - min) / (max - min)) * plotH;
  const label = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "short", timeZone: "UTC" });
  const ends = series.map((s) => {
    const last = s.values.map((v, i) => [v, i] as const).filter(([v]) => v !== null).at(-1);
    return last ? { s, i: last[1], v: last[0]! } : null;
  }).filter(Boolean) as { s: (typeof series)[number]; i: number; v: number }[];
  // Keep end labels from colliding: spread them at least 13px apart.
  const placed = ends.map((e) => ({ ...e, ly: y(e.v) })).sort((a, b) => a.ly - b.ly);
  for (let k = 1; k < placed.length; k++) if (placed[k].ly - placed[k - 1].ly < 13) placed[k].ly = placed[k - 1].ly + 13;
  const any = series.some((s) => s.values.some((v) => v !== null));
  return (
    <figure className="chart-box" onMouseLeave={() => setHover(null)}>
      <figcaption>{title}</figcaption>
      <div className="chart-legend" aria-hidden="true">{series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={`${id}-desc`}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * width;
          let best = 0;
          months.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
          setHover(best);
        }}>
        <desc id={`${id}-desc`}>{`${title}. ${series.map((s) => `${s.label}: ${s.values.map((v, i) => `${label(months[i])} ${v === null ? "tanpa data" : `${fmt(v)}${unit}`}`).join(", ")}`).join(". ")}`}</desc>
        {[0, 0.5, 1].map((t) => {
          const v = min + (max - min) * t;
          return <g key={t}><line x1={left} x2={left + plotW} y1={y(v)} y2={y(v)} className="chart-grid" /><text x={left - 6} y={y(v) + 4} textAnchor="end" className="chart-axis">{fmt(v, 0)}</text></g>;
        })}
        {months.map((m, i) => <text key={m} x={x(i)} y={height - 8} textAnchor="middle" className="chart-axis">{label(m)}</text>)}
        {reference !== undefined && <><line x1={left} x2={left + plotW} y1={y(reference)} y2={y(reference)} className="chart-ref" /><text x={left + 4} y={y(reference) - 4} className="chart-ref-label">Target {fmt(reference)}{unit}</text></>}
        {!any && <text x={left + plotW / 2} y={top + plotH / 2} textAnchor="middle" className="chart-empty">Belum ada skor pada 6 bulan ini</text>}
        {series.map((s) => {
          // Gaps stay gaps: a missing month breaks the line instead of being drawn as zero.
          const segments: string[] = [];
          let current = "";
          s.values.forEach((v, i) => {
            if (v === null) { if (current) segments.push(current); current = ""; return; }
            current += `${current ? "L" : "M"}${x(i)},${y(v)}`;
          });
          if (current) segments.push(current);
          return (
            <g key={s.key}>
              {segments.map((d, k) => <path key={k} d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />)}
              {s.values.map((v, i) => v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />)}
            </g>
          );
        })}
        {placed.map((e) => <text key={e.s.key} x={left + plotW + 8} y={e.ly + 4} className="chart-label">{e.s.label} {fmt(e.v, 1)}</text>)}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={top} y2={top + plotH} className="chart-crosshair" />}
      </svg>
      {hover !== null && (
        <div className="chart-tip" role="status" style={{ left: `${(x(hover) / width) * 100}%`, top: 40 }}>
          <div className="chart-tip-title">{new Date(`${months[hover]}-01T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" })}</div>
          {series.map((s) => <div key={s.key}><i style={{ background: s.color }} />{s.label}: {s.values[hover] === null ? "tanpa data" : `${fmt(s.values[hover]!)}${unit}`}</div>)}
        </div>
      )}
    </figure>
  );
}

export const neutralColor = neutral;

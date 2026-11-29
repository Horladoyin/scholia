"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Diagram, DiagramItem, GraphSpec, SketchShape } from "@/types";
import { compileExpression } from "@/lib/math-expr";
import { fitSize, placeLabels, sketchBox, textLayout } from "@/lib/diagram/sketch";
import { boxesWords, layoutBoxes, type BoxesLayout } from "@/lib/diagram/boxes";
import { lintSketch, serious } from "@/lib/diagram/lint";
import { fixCompare } from "@/lib/diagram/compare";
import { isLibType, type LibType } from "@/lib/diagram/libs";
import { LibDiagram } from "./lib-diagram";

/**
 * Draws a lesson diagram from the small description the AI wrote (lib/ai/lesson.ts toDiagram): no image model,
 * no raw SVG from the AI, so it costs nothing, works offline and always matches the theme.
 * The SVG is laid out at the real width of its box, so text stays readable on a phone.
 */

const FS = 13; // label size
const FS_SM = 11.5; // detail size
const LH = 17;
const LH_SM = 15;
const PAD = 10;

/** Break text into lines that fit `w` px (approximate glyph width), at most `max` lines */
function wrap(text: string, w: number, fs = FS, max = 3): string[] {
  const per = Math.max(4, Math.floor(w / (fs * 0.56)));
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= per) line = next;
    else {
      if (line) lines.push(line);
      line = word.length > per ? `${word.slice(0, per - 1)}…` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > max) {
    const cut = lines.slice(0, max);
    cut[max - 1] = `${cut[max - 1].replace(/…$/, "").slice(0, per - 1)}…`;
    return cut;
  }
  return lines;
}

const boxH = (w: number, label: string, detail?: string, withDetail = true) =>
  PAD * 2 + wrap(label, w - PAD * 2).length * LH + (withDetail && detail ? 4 + wrap(detail, w - PAD * 2, FS_SM, 3).length * LH_SM : 0);

/** A rounded box with a centred label (and its detail under it) */
function Box({ x, y, w, h, label, detail, accent, withDetail = true }: { x: number; y: number; w: number; h: number; label: string; detail?: string; accent?: boolean; withDetail?: boolean }) {
  const lines = wrap(label, w - PAD * 2);
  const dl = withDetail && detail ? wrap(detail, w - PAD * 2, FS_SM, 3) : [];
  const inner = lines.length * LH + (dl.length ? 4 + dl.length * LH_SM : 0);
  const top = y + (h - inner) / 2;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={10} className={accent ? "dg-box dg-box-accent" : "dg-box"} />
      {lines.map((l, i) => (
        <text key={i} x={x + w / 2} y={top + LH * (i + 1) - 4} textAnchor="middle" className={accent ? "dg-label dg-label-accent" : "dg-label"}>
          {l}
        </text>
      ))}
      {dl.map((l, i) => (
        <text key={`d${i}`} x={x + w / 2} y={top + lines.length * LH + 4 + LH_SM * (i + 1) - 3} textAnchor="middle" className={accent ? "dg-detail dg-detail-accent" : "dg-detail"}>
          {l}
        </text>
      ))}
    </g>
  );
}

function Arrow({ d, marker }: { d: string; marker: string }) {
  return <path d={d} className="dg-arrow" markerEnd={`url(#${marker})`} />;
}

// ---------- layouts ----------

interface Drawn {
  h: number;
  body: ReactNode;
}

function flow(items: DiagramItem[], W: number, m: string, loop = false): Drawn {
  const n = items.length;
  const cols = W < 460 ? 1 : n <= 4 ? n : 3;
  const gap = cols === 1 ? 0 : 34;
  const vgap = 30;
  // A cycle drawn as a list keeps room on the right for the arrow back to the start
  const bw = cols === 1 ? Math.min(W - (loop ? 48 : 8), 340) : (W - gap * (cols - 1)) / cols;
  const rows = Math.ceil(n / cols);
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...items.slice(r * cols, r * cols + cols).map((it) => boxH(bw, it.label, it.detail))));
  const rowY = rowH.map((_, r) => rowH.slice(0, r).reduce((a, b) => a + b + vgap, 0));
  const pos = items.map((_, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const x = cols === 1 ? (loop ? (W - 40 - bw) / 2 : (W - bw) / 2) : c * (bw + gap);
    return { x, y: rowY[r], h: rowH[r] };
  });
  const arrows: ReactNode[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = pos[i];
    const b = pos[i + 1];
    if (a.y === b.y) arrows.push(<Arrow key={i} marker={m} d={`M${a.x + bw + 3} ${a.y + a.h / 2} L${b.x - 5} ${b.y + b.h / 2}`} />);
    else if (cols === 1) arrows.push(<Arrow key={i} marker={m} d={`M${a.x + bw / 2} ${a.y + a.h + 3} L${b.x + bw / 2} ${b.y - 5}`} />);
    else {
      // Next row: down from this box, across, and into the first box of the row below
      const midY = a.y + a.h + vgap / 2;
      arrows.push(<Arrow key={i} marker={m} d={`M${a.x + bw / 2} ${a.y + a.h + 3} L${a.x + bw / 2} ${midY} L${b.x + bw / 2} ${midY} L${b.x + bw / 2} ${b.y - 5}`} />);
    }
  }
  if (loop && cols === 1 && n > 1) {
    const a = pos[n - 1];
    const b = pos[0];
    const rx = a.x + bw + 22;
    arrows.push(<Arrow key="loop" marker={m} d={`M${a.x + bw + 3} ${a.y + a.h / 2} H${rx} V${b.y + b.h / 2} H${b.x + bw + 5}`} />);
  }
  return {
    h: rowY[rows - 1] + rowH[rows - 1] + 2,
    body: (
      <>
        {arrows}
        {items.map((it, i) => (
          <Box key={i} x={pos[i].x} y={pos[i].y} w={bw} h={pos[i].h} label={loop ? `${i + 1}. ${it.label}` : it.label} detail={it.detail} accent={i === 0} />
        ))}
      </>
    ),
  };
}

/** Points round a circle (cycle, parts) */
function ring(n: number, cx: number, cy: number, rx: number, ry: number) {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), a };
  });
}

function cycle(items: DiagramItem[], W: number, m: string): Drawn {
  const n = items.length;
  const bw = Math.min(150, Math.max(96, W / 4.2));
  const bh = Math.max(...items.map((it) => boxH(bw, it.label, undefined, false)));
  const H = Math.min(W * 0.5, 300) + bh * 1.5;
  const cx = W / 2;
  const cy = H / 2;
  const rx = W / 2 - bw / 2 - 4;
  const ry = H / 2 - bh / 2 - 4;
  const pts = ring(n, cx, cy, rx, ry);
  // Arrows follow the ring between boxes, as arcs of the same ellipse
  const step = (2 * Math.PI) / n;
  const trim = Math.min(step * 0.32, Math.atan2(bw * 0.62, Math.max(rx, ry)));
  const arcs = pts.map((p, i) => {
    const a0 = p.a + trim;
    const a1 = p.a + step - trim;
    const s = { x: cx + rx * Math.cos(a0), y: cy + ry * Math.sin(a0) };
    const e = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
    return <Arrow key={i} marker={m} d={`M${s.x} ${s.y} A${rx} ${ry} 0 0 1 ${e.x} ${e.y}`} />;
  });
  return {
    h: H,
    body: (
      <>
        {arcs}
        {pts.map((p, i) => (
          <Box key={i} x={p.x - bw / 2} y={p.y - bh / 2} w={bw} h={bh} label={`${i + 1}. ${items[i].label}`} withDetail={false} accent={i === 0} />
        ))}
      </>
    ),
  };
}

function parts(center: string, items: DiagramItem[], W: number): Drawn {
  const n = items.length;
  const bw = Math.min(150, Math.max(92, W / 4.4));
  const bh = Math.max(...items.map((it) => boxH(bw, it.label, undefined, false)));
  const R = Math.min(W * 0.42, 250) + bh * 2;
  const cx = W / 2;
  const hubW = Math.min(170, W * 0.32);
  const hubH = boxH(hubW, center, undefined, false) + 6;
  const ring0 = ring(n, cx, R / 2, W / 2 - bw / 2 - 4, R / 2 - bh / 2 - 4);
  // With few parts the ring leaves a gap at the bottom: crop to what is drawn
  const top = Math.min(...ring0.map((p) => p.y - bh / 2), R / 2 - hubH / 2) - 2;
  const bottom = Math.max(...ring0.map((p) => p.y + bh / 2), R / 2 + hubH / 2) + 2;
  const pts = ring0.map((p) => ({ x: p.x, y: p.y - top }));
  const cy = R / 2 - top;
  const H = bottom - top;
  return {
    h: H,
    body: (
      <>
        {pts.map((p, i) => (
          <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} className="dg-spoke" />
        ))}
        <Box x={cx - hubW / 2} y={cy - hubH / 2} w={hubW} h={hubH} label={center} accent withDetail={false} />
        {pts.map((p, i) => (
          <Box key={i} x={p.x - bw / 2} y={p.y - bh / 2} w={bw} h={bh} label={items[i].label} withDetail={false} />
        ))}
      </>
    ),
  };
}

function tree(root: string, items: DiagramItem[], W: number): Drawn {
  const n = items.length;
  const cols = W < 460 ? Math.min(2, n) : n;
  const gap = W < 460 ? 16 : 12;
  const bw = (W - gap * (cols - 1)) / cols;
  const rw = Math.min(240, W * 0.6);
  const rh = boxH(rw, root, undefined, false) + 4;
  const rows = Math.ceil(n / cols);
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...items.slice(r * cols, r * cols + cols).map((it) => boxH(bw, it.label, it.detail))));
  const top = rh + 40;
  const rowY = rowH.map((_, r) => top + rowH.slice(0, r).reduce((a, b) => a + b + 22, 0));
  const busY = rh + 20;
  const lines: ReactNode[] = [<line key="stem" x1={W / 2} y1={rh} x2={W / 2} y2={busY} className="dg-spoke" />];
  const firstRow = items.slice(0, cols).map((_, c) => c * (bw + gap) + bw / 2);
  if (firstRow.length > 1) lines.push(<line key="bus" x1={firstRow[0]} y1={busY} x2={firstRow[firstRow.length - 1]} y2={busY} className="dg-spoke" />);
  items.forEach((_, i) => {
    const r = Math.floor(i / cols);
    const x = (i % cols) * (bw + gap) + bw / 2;
    // The first row hangs from the bar; later rows (narrow screens) hang from the box above
    if (r === 0) lines.push(<line key={i} x1={x} y1={busY} x2={x} y2={rowY[0]} className="dg-spoke" />);
    else lines.push(<line key={i} x1={x} y1={rowY[r - 1] + rowH[r - 1]} x2={x} y2={rowY[r]} className="dg-spoke" />);
  });
  return {
    h: rowY[rows - 1] + rowH[rows - 1] + 2,
    body: (
      <>
        {lines}
        <Box x={(W - rw) / 2} y={0} w={rw} h={rh} label={root} accent withDetail={false} />
        {items.map((it, i) => {
          const r = Math.floor(i / cols);
          return <Box key={i} x={(i % cols) * (bw + gap)} y={rowY[r]} w={bw} h={rowH[r]} label={it.label} detail={it.detail} />;
        })}
      </>
    ),
  };
}

function compare(center: string | undefined, items: DiagramItem[], W: number): Drawn {
  const [na, nb] = (center || "A|B").split("|").map((s) => s.trim());
  const gap = 28;
  const cw = (W - gap) / 2;
  const cols = [items.filter((i) => i.side === "a"), items.filter((i) => i.side === "b")];
  const head = Math.max(boxH(cw, na || "A", undefined, false), boxH(cw, nb || "B", undefined, false));
  const rows = Math.max(cols[0].length, cols[1].length);
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...cols.map((c) => (c[r] ? boxH(cw, c[r].label, c[r].detail) : 0))));
  const rowY = rowH.map((_, r) => head + 12 + rowH.slice(0, r).reduce((a, b) => a + b + 10, 0));
  return {
    h: rows ? rowY[rows - 1] + rowH[rows - 1] + 2 : head,
    body: (
      <>
        <Box x={0} y={0} w={cw} h={head} label={na || "A"} accent withDetail={false} />
        <Box x={cw + gap} y={0} w={cw} h={head} label={nb || "B"} accent withDetail={false} />
        <text x={W / 2} y={head / 2 + 4} textAnchor="middle" className="dg-vs">
          vs
        </text>
        {cols.map((c, k) => c.map((it, r) => <Box key={`${k}-${r}`} x={k ? cw + gap : 0} y={rowY[r]} w={cw} h={rowH[r]} label={it.label} detail={it.detail} />))}
      </>
    ),
  };
}

function timeline(items: DiagramItem[], W: number): Drawn {
  const n = items.length;
  if (W < 560 || n > 5) {
    // Down the page: a line on the left, the date and what happened beside each dot
    const x0 = 14;
    const tw = W - x0 - 22;
    let y = 4;
    const rows = items.map((it) => {
      const dl = it.detail ? wrap(it.detail, tw, FS_SM, 3) : [];
      const ll = wrap(it.label, tw);
      const h = ll.length * LH + dl.length * LH_SM + 14;
      const row = { y, ll, dl, h };
      y += h;
      return row;
    });
    return {
      h: y,
      body: (
        <>
          <line x1={x0} y1={10} x2={x0} y2={y - 14} className="dg-spoke" />
          {rows.map((r, i) => (
            <g key={i}>
              <circle cx={x0} cy={r.y + 8} r={5.5} className="dg-dot" />
              {r.ll.map((l, k) => (
                <text key={k} x={x0 + 18} y={r.y + 12 + LH * k} className="dg-label dg-when">
                  {l}
                </text>
              ))}
              {r.dl.map((l, k) => (
                <text key={`d${k}`} x={x0 + 18} y={r.y + 12 + LH * r.ll.length + LH_SM * k} className="dg-detail" textAnchor="start">
                  {l}
                </text>
              ))}
            </g>
          ))}
        </>
      ),
    };
  }
  const cw = W / n;
  const lineY = 44;
  const dh = Math.max(...items.map((it) => (it.detail ? wrap(it.detail, cw - 12, FS_SM, 4).length * LH_SM : 0)));
  return {
    h: lineY + 26 + dh,
    body: (
      <>
        <line x1={cw / 2} y1={lineY} x2={W - cw / 2} y2={lineY} className="dg-spoke" />
        {items.map((it, i) => {
          const x = cw * i + cw / 2;
          return (
            <g key={i}>
              {wrap(it.label, cw - 8, FS, 2).map((l, k, all) => (
                <text key={k} x={x} y={lineY - 14 - LH * (all.length - 1 - k)} textAnchor="middle" className="dg-label dg-when">
                  {l}
                </text>
              ))}
              <circle cx={x} cy={lineY} r={6} className="dg-dot" />
              {(it.detail ? wrap(it.detail, cw - 12, FS_SM, 4) : []).map((l, k) => (
                <text key={k} x={x} y={lineY + 24 + LH_SM * k} textAnchor="middle" className="dg-detail">
                  {l}
                </text>
              ))}
            </g>
          );
        })}
      </>
    ),
  };
}

const fmt = (v: number) => (Math.abs(v) >= 1000 ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : String(Math.round(v * 100) / 100));

function bars(items: DiagramItem[], W: number): Drawn {
  const lw = Math.min(170, W * 0.32);
  const vw = 54;
  const bwMax = W - lw - vw - 12;
  const max = Math.max(...items.map((i) => i.value || 0)) || 1;
  const rowH = 30;
  return {
    h: items.length * rowH,
    body: (
      <>
        {items.map((it, i) => {
          const y = i * rowH;
          const w = Math.max(2, ((it.value || 0) / max) * bwMax);
          return (
            <g key={i}>
              <text x={lw - 8} y={y + 19} textAnchor="end" className="dg-label">
                {wrap(it.label, lw - 8, FS, 1)[0]}
              </text>
              <rect x={lw} y={y + 6} width={w} height={rowH - 12} rx={4} className="dg-bar" />
              <text x={lw + w + 6} y={y + 19} className="dg-detail dg-value" textAnchor="start">
                {fmt(it.value || 0)}
              </text>
            </g>
          );
        })}
      </>
    ),
  };
}

function lineChart(items: DiagramItem[], W: number): Drawn {
  const vals = items.map((i) => i.value || 0);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  if (lo > 0 && lo < hi * 0.4) lo = 0;
  const left = 46;
  const right = 10;
  const top = 10;
  const ph = Math.min(220, W * 0.5);
  const pw = W - left - right;
  const x = (i: number) => left + (items.length === 1 ? pw / 2 : (i * pw) / (items.length - 1));
  const y = (v: number) => top + ph - ((v - lo) / (hi - lo)) * ph;
  const every = Math.ceil(items.length / Math.max(2, Math.floor(pw / 56)));
  const ticks = [lo, (lo + hi) / 2, hi];
  return {
    h: top + ph + 26,
    body: (
      <>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={left} y1={y(t)} x2={W - right} y2={y(t)} className="dg-grid" />
            <text x={left - 6} y={y(t) + 4} textAnchor="end" className="dg-detail dg-axis">
              {fmt(t)}
            </text>
          </g>
        ))}
        <polyline points={items.map((it, i) => `${x(i)},${y(it.value || 0)}`).join(" ")} className="dg-line" />
        {items.map((it, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(it.value || 0)} r={4} className="dg-dot" />
            {i % every === 0 && (
              <text x={x(i)} y={top + ph + 18} textAnchor="middle" className="dg-detail dg-axis">
                {wrap(it.label, 56, FS_SM, 1)[0]}
              </text>
            )}
          </g>
        ))}
      </>
    ),
  };
}

/** A teacher's quick drawing: the model's marks on a 320 × 180 canvas, drawn here in ink */
function Sketch({ shapes, marker }: { shapes: SketchShape[]; marker: string }) {
  const labels = placeLabels(shapes);
  const label = (i: number, text: string) => {
    const l = labels.get(i);
    if (!l) return null;
    return (
      <text x={l.x} y={l.y} textAnchor={l.anchor} className="sk-text" style={{ fontSize: l.size }}>
        {l.lines
          ? l.lines.map((line, k) => (
              <tspan key={k} x={l.x} dy={k ? l.size * 1.2 : 0}>
                {line}
              </tspan>
            ))
          : text}
      </text>
    );
  };
  return (
    <>
      {shapes.map((s, i) => {
        switch (s.kind) {
          case "rect":
            return (
              <g key={i}>
                <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={3} className="sk-line sk-fill" />
                {s.text && label(i, s.text)}
              </g>
            );
          case "circle":
            return (
              <g key={i}>
                <circle cx={s.x} cy={s.y} r={s.r} className="sk-line sk-fill" />
                {s.text && label(i, s.text)}
              </g>
            );
          case "line":
            return <line key={i} x1={s.x} y1={s.y} x2={s.x2} y2={s.y2} className={s.dashed ? "sk-line sk-dash" : "sk-line"} />;
          case "arrow": {
            const at = labels.get(i);
            return (
              <g key={i}>
                <line x1={s.x} y1={s.y} x2={s.x2} y2={s.y2} className={s.dashed ? "sk-line sk-dash" : "sk-line"} markerEnd={`url(#${marker})`} />
                {s.text && at && (
                  <>
                    {at.leader && <line x1={at.leader[0]} y1={at.leader[1]} x2={at.leader[2]} y2={at.leader[3]} className="sk-leader" />}
                    <text x={at.x} y={at.y} textAnchor={at.anchor} className="sk-text" style={{ fontSize: at.size }}>
                      {s.text}
                    </text>
                  </>
                )}
              </g>
            );
          }
          case "text": {
            const t = textLayout(s, shapes);
            return (
              <text key={i} x={t.x} y={t.top} textAnchor="middle" className="sk-text" style={{ fontSize: t.size }}>
                {t.lines.map((l, k) => (
                  <tspan key={k} x={t.x} dy={k ? t.lh : 0}>
                    {l}
                  </tspan>
                ))}
              </text>
            );
          }
          case "grid": {
            const cols = s.cols || 1;
            const rows = s.rows || 1;
            const cw = (s.w || 0) / cols;
            const ch = (s.h || 0) / rows;
            const d = [`M${s.x} ${s.y}h${s.w}v${s.h}h${-(s.w || 0)}z`];
            for (let c = 1; c < cols; c++) d.push(`M${s.x + c * cw} ${s.y}v${s.h}`);
            for (let r = 1; r < rows; r++) d.push(`M${s.x} ${s.y + r * ch}h${s.w}`);
            return (
              <g key={i}>
                <path d={d.join("")} className="sk-line" />
                {(s.cells || []).map((t, k) =>
                  t ? (
                    <text key={k} x={s.x + (k % cols) * cw + cw / 2} y={s.y + Math.floor(k / cols) * ch + ch / 2 + 5} textAnchor="middle" className="sk-text" style={{ fontSize: fitSize(t, cw) || 10 }}>
                      {t}
                    </text>
                  ) : null,
                )}
              </g>
            );
          }
        }
      })}
    </>
  );
}

/**
 * A boxes diagram as laid out by lib/diagram/boxes.ts: boxes sized to their words, boxes inside boxes,
 * arrows from edge to edge with their labels on a halo so a crossing line never hides a word.
 */
function BoxesDrawing({ l, marker }: { l: BoxesLayout; marker: string }) {
  return (
    <>
      {l.nodes
        .filter((n) => n.holder)
        .map((n) => (
          <g key={`h${n.i}`}>
            <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={8} className="bx-holder" />
            <text x={n.x + 10} y={n.y + 16} className="bx-label">
              {n.lines.join(" ")}
            </text>
          </g>
        ))}
      {l.edges.map((e) => (
        <polyline
          key={`e${e.i}`}
          points={e.points.map((p) => p.join(",")).join(" ")}
          className="bx-edge"
          markerEnd={e.kind === "line" ? undefined : `url(#${marker})`}
          markerStart={e.kind === "both" ? `url(#${marker})` : undefined}
        />
      ))}
      {l.nodes
        .filter((n) => !n.holder)
        .map((n) => {
          const total = n.lines.length * 16 + (n.note.length ? 4 + n.note.length * 14 : 0);
          const top = n.y + (n.h - total) / 2 + 12;
          const cx = n.x + n.w / 2;
          return (
            <g key={`n${n.i}`}>
              <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={5} className="bx-node" />
              <text x={cx} y={top} textAnchor="middle" className="bx-label">
                {n.lines.map((t, k) => (
                  <tspan key={k} x={cx} dy={k ? 16 : 0}>
                    {t}
                  </tspan>
                ))}
              </text>
              {n.note.length > 0 && (
                <text x={cx} y={top + n.lines.length * 16 + 3} textAnchor="middle" className="bx-note">
                  {n.note.map((t, k) => (
                    <tspan key={k} x={cx} dy={k ? 14 : 0}>
                      {t}
                    </tspan>
                  ))}
                </text>
              )}
            </g>
          );
        })}
      {l.edges.map((e) =>
        e.label ? (
          <text key={`l${e.i}`} x={e.label.x} y={e.label.y - (e.label.lines.length - 1) * 7 + 4} textAnchor="middle" className="bx-edge-label">
            {e.label.lines.map((t, k) => (
              <tspan key={k} x={e.label!.x} dy={k ? 14 : 0}>
                {t}
              </tspan>
            ))}
          </text>
        ) : null,
      )}
    </>
  );
}

function draw(d: Diagram, W: number, marker: string): Drawn {
  switch (d.type) {
    case "flow":
      return flow(d.items, W, marker);
    // On a phone a ring is too cramped: a cycle becomes a list that loops back, parts become branches
    case "cycle":
      return W < 460 ? flow(d.items, W, marker, true) : cycle(d.items, W, marker);
    case "parts":
      return W < 460 ? tree(d.center || d.title, d.items, W) : parts(d.center || d.title, d.items, W);
    case "tree":
      return tree(d.center || d.title, d.items, W);
    case "compare":
      return compare(d.center, d.items, W);
    case "timeline":
      return timeline(d.items, W);
    case "bars":
      return bars(d.items, W);
    case "line":
      return lineChart(d.items, W);
    default:
      return { h: 0, body: null };
  }
}

/** What the diagram shows, in words (screen readers, and the "As a list" view) */
/** Round tick spacing (1, 2 or 5 × 10ⁿ) for a span */
function tickStep(span: number, want = 6): number {
  const raw = span / want;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag;
}
const num = (v: number) => String(Math.round(v * 1000) / 1000);
const DASH = [undefined, "6 5", "2 4"];

/** A function graph, plotted by the app: axes, grid, up to 3 curves in ink (solid, dashed, dotted) and marked points */
function GraphPlot({ g }: { g: GraphSpec }) {
  const W = 320;
  const H = 210;
  const L = 34;
  const R = 12;
  const T = 12;
  const B = 26;
  const [x0, x1] = g.x;
  const fns = g.fns.map((src) => ({ src, f: compileExpression(src) })).filter((x): x is { src: string; f: (x: number) => number } => !!x.f);
  const N = 240;
  const samples = fns.map(({ f }) => Array.from({ length: N + 1 }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / N;
    const y = f(x);
    return [x, Number.isFinite(y) ? y : NaN] as const;
  }));
  let y0: number;
  let y1: number;
  if (g.y) {
    [y0, y1] = g.y;
  } else {
    // Fit the curves, ignoring the far tails of things like tan or 1/x
    const ys = samples.flat().map(([, y]) => y).filter((y) => !Number.isNaN(y)).sort((a, b) => a - b);
    ys.push(...g.points.map((p) => p.y));
    ys.sort((a, b) => a - b);
    const lo = ys[Math.floor(ys.length * 0.03)] ?? -1;
    const hi = ys[Math.ceil(ys.length * 0.97) - 1] ?? 1;
    const pad = (hi - lo || 2) * 0.12;
    y0 = Math.min(lo - pad, ...g.points.map((p) => p.y - pad));
    y1 = Math.max(hi + pad, ...g.points.map((p) => p.y + pad));
    // Show the x-axis when it's close
    if (y0 > 0 && y0 < (y1 - y0) * 0.6) y0 = 0;
    if (y1 < 0 && -y1 < (y1 - y0) * 0.6) y1 = 0;
  }
  const sx = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const sy = (y: number) => T + ((y1 - y) / (y1 - y0)) * (H - T - B);
  const xs = tickStep(x1 - x0);
  const ys2 = tickStep(y1 - y0, 5);
  const xt: number[] = [];
  for (let v = Math.ceil(x0 / xs) * xs; v <= x1 + 1e-9; v += xs) xt.push(v);
  const yt: number[] = [];
  for (let v = Math.ceil(y0 / ys2) * ys2; v <= y1 + 1e-9; v += ys2) yt.push(v);
  const axisY = y0 <= 0 && y1 >= 0 ? sy(0) : H - B;
  const axisX = x0 <= 0 && x1 >= 0 ? sx(0) : L;
  const clip = `gclip-${Math.round(x0 * 7 + x1 * 13 + y0 * 17)}`;
  const paths = samples.map((pts) => {
    let d = "";
    let pen = false;
    let prev = NaN;
    for (const [x, y] of pts) {
      const ok = !Number.isNaN(y) && Math.abs(y) < 1e6;
      // Lift the pen at gaps and at near-vertical jumps (asymptotes)
      if (!ok || (pen && Math.abs(y - prev) > (y1 - y0) * 3)) {
        pen = false;
        prev = y;
        continue;
      }
      d += `${pen ? "L" : "M"}${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`;
      pen = true;
      prev = y;
    }
    return d;
  });
  return (
    <>
      <defs>
        <clipPath id={clip}>
          <rect x={L} y={T} width={W - L - R} height={H - T - B} />
        </clipPath>
      </defs>
      {xt.map((v) => (
        <line key={`gx${v}`} x1={sx(v)} y1={T} x2={sx(v)} y2={H - B} className="gr-grid" />
      ))}
      {yt.map((v) => (
        <line key={`gy${v}`} x1={L} y1={sy(v)} x2={W - R} y2={sy(v)} className="gr-grid" />
      ))}
      <line x1={L} y1={axisY} x2={W - R} y2={axisY} className="gr-axis" />
      <line x1={axisX} y1={T} x2={axisX} y2={H - B} className="gr-axis" />
      {xt.map((v) => (
        <text key={`tx${v}`} x={sx(v)} y={H - B + 14} textAnchor="middle" className="gr-tick">
          {num(v)}
        </text>
      ))}
      {yt.map((v) => (
        <text key={`ty${v}`} x={L - 5} y={sy(v) + 3.5} textAnchor="end" className="gr-tick">
          {num(v)}
        </text>
      ))}
      <g clipPath={`url(#${clip})`}>
        {paths.map((d, i) => (
          <path key={i} d={d} className="gr-curve" strokeDasharray={DASH[i]} />
        ))}
      </g>
      {g.points
        .filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1)
        .map((p, i) => (
          <g key={`p${i}`}>
            <circle cx={sx(p.x)} cy={sy(p.y)} r={3.5} className="gr-point" />
            {p.label && (
              <text x={sx(p.x) + (sx(p.x) > W - 70 ? -7 : 7)} y={sy(p.y) - 7} textAnchor={sx(p.x) > W - 70 ? "end" : "start"} className="gr-label">
                {p.label}
              </text>
            )}
          </g>
        ))}
    </>
  );
}

const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" };
/** "y = x^2 - 4*x" as it's written by hand: "y = x² − 4x" */
function prettyExpr(s: string): string {
  return s
    .replace(/\^\(?(-?\d+)\)?/g, (_, n: string) => [...n].map((c) => SUP[c] || c).join(""))
    .replace(/(\d)\s*\*\s*(?=[a-z(])/gi, "$1")
    .replace(/\s*\*\s*/g, " × ")
    .replace(/ - /g, " − ")
    .replace(/sqrt/g, "√");
}

/** Key for a graph with more than one curve: the line style next to each expression */
function GraphKey({ fns }: { fns: string[] }) {
  if (fns.length < 2) return null;
  return (
    <ul className="gr-key">
      {fns.map((f, i) => (
        <li key={i}>
          <svg width="26" height="8" aria-hidden="true">
            <line x1="1" y1="4" x2="25" y2="4" className="gr-curve" strokeDasharray={DASH[i]} />
          </svg>
          {prettyExpr(f)}
        </li>
      ))}
    </ul>
  );
}

function diagramWords(d: Diagram): string {
  if (isLibType(d.type)) return [d.title, d.caption].filter(Boolean).join(". ");
  if (d.type === "boxes" && d.boxes) return `${d.title}. ${boxesWords(d.boxes).join(". ")}.`;
  if (d.type === "graph" && d.graph) {
    const pts = d.graph.points.map((p) => `${p.label ? p.label + " at " : ""}(${p.x}, ${p.y})`);
    return `${d.title}. Graph of ${d.graph.fns.join(" and ")} for x from ${d.graph.x[0]} to ${d.graph.x[1]}${pts.length ? `. Marked: ${pts.join(", ")}` : ""}.`;
  }
  if (d.type === "sketch") {
    const words = (d.shapes || []).flatMap((s) => [s.text || "", ...(s.cells || [])]).filter(Boolean);
    return `${d.title}. ${words.join(", ")}.`;
  }
  const items = d.items.map((i) => `${i.label}${i.value !== undefined ? ` ${fmt(i.value)}` : ""}${i.detail ? ` (${i.detail})` : ""}`);
  const lead = d.center ? `${d.center}: ` : "";
  return `${d.title}. ${lead}${items.join(d.type === "flow" || d.type === "cycle" ? ", then " : "; ")}${d.type === "cycle" ? ", and back to the start" : ""}.`;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}


/** A diagram as a figure; a comparison whose two names are missing (older lessons) isn't drawn at all */
export function DiagramFigure({ diagram }: { diagram: Diagram }) {
  if (isLibType(diagram.type)) return diagram.code ? <LibFigure diagram={diagram} type={diagram.type} code={diagram.code} /> : null;
  const fixed = fixCompare(diagram);
  return fixed ? <Figure diagram={fixed} /> : null;
}

/** A Mermaid, JSXGraph or molecule diagram; one that won't draw is left out rather than shown broken */
function LibFigure({ diagram, type, code }: { diagram: Diagram; type: LibType; code: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [asCode, setAsCode] = useState(false);
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  const label = [diagram.title, diagram.caption].filter(Boolean).join(". ");
  return (
    <figure className="ln-figure">
      <div ref={ref} className="ln-figure-canvas">
        {asCode ? (
          <pre className="ln-figure-code">
            <code>{code}</code>
          </pre>
        ) : (
          <LibDiagram type={type} code={code} width={width} label={label} onFail={() => setFailed(true)} />
        )}
      </div>
      <figcaption className="ln-figure-caption">
        <span>{diagram.caption || diagram.title}</span>
        <button type="button" className="ln-figure-toggle" aria-pressed={asCode} onClick={() => setAsCode((v) => !v)}>
          {asCode ? "Show the drawing" : type === "molecule" ? "Show the formula" : "Show the code"}
        </button>
      </figcaption>
    </figure>
  );
}

function Figure({ diagram }: { diagram: Diagram }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  // A sketch that fails the drawing check (words on words, a broken path) opens as text; it can still be shown
  const [asList, setAsList] = useState(() => diagram.type === "sketch" && serious(lintSketch(diagram.shapes || [])).length > 0);
  const marker = `dg-arrow-${useId().replace(/:/g, "")}`;
  const sketch = diagram.type === "sketch";
  const graph = diagram.type === "graph" ? diagram.graph : undefined;
  const boxes = diagram.type === "boxes" ? diagram.boxes : undefined;
  const W = Math.min(760, Math.max(260, width));
  const laid = width && boxes ? layoutBoxes(boxes, W - 8) : null;
  const drawn = width && !sketch && !graph && !boxes ? draw(diagram, W, marker) : null;
  const details = diagram.items.filter((i) => i.detail);
  // Cycle and parts only fit labels in the drawing; their details are listed under it
  const legend = (diagram.type === "cycle" || diagram.type === "parts") && details.length > 0 && W >= 460;
  const head = (
    <defs>
      <marker id={marker} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M1 1.5 L9 5 L1 8.5" className="dg-head" />
      </marker>
    </defs>
  );
  const words = graph
    ? [...graph.fns, ...graph.points.map((p) => `${p.label || "point"} (${p.x}, ${p.y})`)]
    : boxes
      ? boxesWords(boxes)
      : sketch
      ? (diagram.shapes || []).flatMap((s) => [s.text || "", ...(s.cells || [])]).filter(Boolean)
      : [];

  return (
    <figure className="ln-figure">
      <div ref={ref} className="ln-figure-canvas">
        {asList ? (
          boxes ? (
            <ul className="ln-figure-list ln-figure-facts">
              {words.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          ) : sketch || graph ? (
            <p className="ln-figure-words">{words.join(" · ")}</p>
          ) : (
            <ol className="ln-figure-list">
              {diagram.center && <li className="ln-figure-center">{diagram.center.replace("|", " vs ")}</li>}
              {diagram.items.map((it, i) => (
                <li key={i}>
                  <b>{it.label}</b>
                  {it.value !== undefined && ` ${fmt(it.value)}`}
                  {it.side && ` (${(diagram.center || "A|B").split("|")[it.side === "a" ? 0 : 1]?.trim()})`}
                  {it.detail && <span>{` ${it.detail}`}</span>}
                </li>
              ))}
            </ol>
          )
        ) : graph ? (
          <>
            <svg className="ln-svg ln-sketch" viewBox="0 0 320 210" role="img" aria-label={diagramWords(diagram)}>
              <GraphPlot g={graph} />
            </svg>
            <GraphKey fns={graph.fns} />
          </>
        ) : boxes ? (
          laid && (
            <svg className="ln-svg" width={Math.min(laid.w, W)} viewBox={`0 0 ${laid.w} ${laid.h}`} role="img" aria-label={diagramWords(diagram)}>
              {head}
              <BoxesDrawing l={laid} marker={marker} />
            </svg>
          )
        ) : sketch ? (
          <svg className="ln-svg ln-sketch" viewBox={`0 ${sketchBox(diagram.shapes || [])[0]} 320 ${sketchBox(diagram.shapes || [])[1]}`} role="img" aria-label={diagramWords(diagram)}>
            {head}
            <Sketch shapes={diagram.shapes || []} marker={marker} />
          </svg>
        ) : (
          drawn && (
            <svg className="ln-svg" width={W} height={drawn.h + 8} viewBox={`-4 -4 ${W + 8} ${drawn.h + 8}`} role="img" aria-label={diagramWords(diagram)}>
              {head}
              {drawn.body}
            </svg>
          )
        )}
      </div>
      {!asList && legend && (
        <ol className="ln-figure-legend">
          {diagram.items.map((it, i) =>
            it.detail ? (
              <li key={i}>
                <b>{diagram.type === "cycle" ? `${i + 1}. ${it.label}` : it.label}</b> {it.detail}
              </li>
            ) : null,
          )}
        </ol>
      )}
      <figcaption className="ln-figure-caption">
        <span>{diagram.type === "graph" ? prettyExpr(diagram.caption || diagram.title) : diagram.caption || diagram.title}</span>
        <button type="button" className="ln-figure-toggle" aria-pressed={asList} onClick={() => setAsList((v) => !v)}>
          {asList ? "Show the drawing" : "Read as text"}
        </button>
      </figcaption>
    </figure>
  );
}

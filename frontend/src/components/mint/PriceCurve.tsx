"use client";

import { useMemo } from "react";
import { blocksToDuration, formatGnot } from "@/chain/format";
import { curvePoints, floorHeight, isDutch, phasePrice } from "@/chain/price";
import type { Phase } from "@/chain/schemas";
import { chain } from "@/config/chain";

const W = 640;
const H = 280;
const PAD = { l: 56, r: 20, t: 34, b: 44 };
const PLOT_W = W - PAD.l - PAD.r;
const PLOT_H = H - PAD.t - PAD.b;

/** "+1 h 30 min" style offset for an axis tick, from block counts. */
function offsetLabel(blocks: number): string {
  if (blocks === 0) return "start";
  return `+${blocksToDuration(blocks).replace(/^≈ /, "")}`;
}

/** Up to five evenly spaced, round-ish time ticks across the phase. */
function timeTicks(span: number): number[] {
  const minutes = (span * chain.avgBlockMs) / 60_000;
  const steps = [15, 30, 60, 120, 180, 360, 720, 1440];
  const stepMin = steps.find((s) => minutes / s <= 5) ?? 2880;
  const stepBlocks = Math.max(1, Math.round((stepMin * 60_000) / chain.avgBlockMs));
  const out: number[] = [];
  for (let b = 0; b <= span; b += stepBlocks) out.push(b);
  return out;
}

/**
 * The whole price schedule of one phase as a step function, drawn from the
 * phase parameters the mint realm returns. The elapsed part is shaded, the
 * "now" marker carries the chain's own `mint.Price` for the current block.
 * The curve is always fully drawn; the motion (a bright trace over the
 * elapsed part, the sliding marker) is an enhancement on top.
 */
export function PriceCurve({ phase, head, chainPrice }: { phase: Phase; head: number | undefined; chainPrice: number | undefined }) {
  const pts = useMemo(() => curvePoints(phase), [phase]);
  const span = Math.max(1, phase.endHeight - phase.startHeight);
  const dutch = isDutch(phase);
  const top = phase.startPrice;
  const bottom = dutch ? phase.floorPrice : 0;
  // Leave headroom so a fixed price sits mid-chart instead of on the frame.
  const yMax = dutch ? top : top * 1.6 || 1;
  const yMin = dutch ? Math.max(0, bottom - (top - bottom) * 0.12) : 0;

  const x = (h: number) => PAD.l + ((Math.min(Math.max(h, phase.startHeight), phase.endHeight) - phase.startHeight) / span) * PLOT_W;
  const y = (p: number) => PAD.t + (1 - (p - yMin) / Math.max(1, yMax - yMin)) * PLOT_H;

  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.height).toFixed(1)} ${y(p.price).toFixed(1)}`).join(" ");
  const inWindow = head !== undefined && head >= phase.startHeight && head <= phase.endHeight;
  const before = head !== undefined && head < phase.startHeight;
  const nowH = head === undefined ? phase.startHeight : Math.min(Math.max(head, phase.startHeight), phase.endHeight);
  const nowPrice = chainPrice ?? phasePrice(phase, nowH);

  // Elapsed part of the schedule: points up to "now", closed down to the axis.
  const elapsed = pts.filter((p) => p.height <= nowH);
  const elapsedLine = [...elapsed, { height: nowH, price: phasePrice(phase, nowH) }]
    .map((p, i) => `${i ? "L" : "M"}${x(p.height).toFixed(1)} ${y(p.price).toFixed(1)}`)
    .join(" ");
  const elapsedArea = `${elapsedLine} L${x(nowH).toFixed(1)} ${PAD.t + PLOT_H} L${PAD.l} ${PAD.t + PLOT_H} Z`;

  const priceTicks = dutch ? [top, Math.round((top + bottom) / 2), bottom] : [top];
  const ticks = timeTicks(span);
  const hx = x(nowH);
  const labelRight = hx > PAD.l + PLOT_W * 0.7;

  const summary = dutch
    ? `Starts at ${formatGnot(top)}, drops ${formatGnot(phase.stepAmount)} every ${blocksToDuration(phase.stepBlocks).replace(/^≈ /, "≈")} and reaches the ${formatGnot(bottom)} floor ${blocksToDuration(floorHeight(phase) - phase.startHeight).replace(/^≈ /, "≈ ")} after the phase opens.`
    : `Fixed price of ${formatGnot(top)} for the whole phase.`;

  return (
    <figure className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-labelledby="curve-title curve-desc">
        <title id="curve-title">Mint price schedule</title>
        <desc id="curve-desc">
          {summary} {inWindow ? `Now: ${formatGnot(nowPrice)}.` : before ? "The phase has not started." : "The phase has ended."}
        </desc>

        <text x={PAD.l - 10} y={PAD.t - 16} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily="var(--font-mono)">
          GNOT
        </text>
        {priceTicks.map((p) => (
          <g key={p}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(p)} y2={y(p)} stroke="var(--line)" strokeDasharray="3 5" />
            <text x={PAD.l - 10} y={y(p) + 4} textAnchor="end" fontSize="12" fill="var(--muted)" fontFamily="var(--font-mono)">
              {formatGnot(p, { unit: false })}
            </text>
          </g>
        ))}

        <line x1={PAD.l} x2={W - PAD.r} y1={PAD.t + PLOT_H} y2={PAD.t + PLOT_H} stroke="var(--line-strong)" />
        {ticks.map((b) => (
          <g key={b}>
            <line x1={x(phase.startHeight + b)} x2={x(phase.startHeight + b)} y1={PAD.t + PLOT_H} y2={PAD.t + PLOT_H + 5} stroke="var(--line-strong)" />
            <text x={x(phase.startHeight + b)} y={PAD.t + PLOT_H + 20} textAnchor={b === 0 ? "start" : "middle"} fontSize="11" fill="var(--muted)" fontFamily="var(--font-mono)">
              {offsetLabel(b)}
            </text>
          </g>
        ))}
        <text x={W - PAD.r} y={PAD.t + PLOT_H + 20} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily="var(--font-mono)">
          end
        </text>

        {(inWindow || (!before && head !== undefined)) && <path d={elapsedArea} fill="var(--accent-soft)" />}
        <path d={line} fill="none" stroke="var(--muted)" strokeWidth="2" strokeLinejoin="round" />
        {(inWindow || (!before && head !== undefined)) && (
          <path d={elapsedLine} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinejoin="round" className="anim-trace" />
        )}

        {inWindow && (
          <g className="transition-transform duration-700" style={{ transform: `translate(${hx}px, 0)` }}>
            <line x1={0} x2={0} y1={PAD.t - 8} y2={PAD.t + PLOT_H} stroke="var(--ink-2)" strokeWidth="1" strokeDasharray="2 3" />
            <circle cx={0} cy={y(nowPrice)} r="6" fill="var(--accent)" stroke="var(--ground)" strokeWidth="2" />
            <text x={labelRight ? -10 : 10} y={y(nowPrice) - 12} textAnchor={labelRight ? "end" : "start"} fontSize="13" fontWeight="600" fill="var(--ink)" fontFamily="var(--font-mono)">
              now · {formatGnot(nowPrice)}
            </text>
          </g>
        )}
      </svg>
      <figcaption className="text-xs text-muted">
        {summary} Times are estimates at ≈ {(chain.avgBlockMs / 1000).toFixed(1)} s per block; blocks #{phase.startHeight}–#{phase.endHeight}.
      </figcaption>
    </figure>
  );
}

/**
 * A fixed-price phase (start price == floor, or no step): a flat chart says
 * nothing, so the price is shown plainly with the phase window. While the
 * phase is live, the figure is the chain's own `mint.Price`.
 */
export function FixedPrice({ phase, head, chainPrice }: { phase: Phase; head: number | undefined; chainPrice: number | undefined }) {
  const live = head !== undefined && head >= phase.startHeight && head <= phase.endHeight;
  const price = live && chainPrice !== undefined && chainPrice > 0 ? chainPrice : phase.startPrice;
  const when =
    head === undefined
      ? null
      : head < phase.startHeight
        ? `Opens in ${blocksToDuration(phase.startHeight - head)}`
        : head <= phase.endHeight
          ? `Ends in ${blocksToDuration(phase.endHeight - head)}`
          : "The phase has ended";
  return (
    <div className="flex flex-col gap-1" data-testid="fixed-price">
      <p className="font-mono text-3xl text-accent">{price === 0 ? "Free" : formatGnot(price)}</p>
      <p className="text-sm text-ink-2">Fixed price for the whole phase: it does not change from block to block.</p>
      <p className="text-xs text-muted">
        {when ? `${when} · ` : ""}blocks #{phase.startHeight}–#{phase.endHeight}, times are estimates at ≈ {(chain.avgBlockMs / 1000).toFixed(1)} s per block.
      </p>
    </div>
  );
}

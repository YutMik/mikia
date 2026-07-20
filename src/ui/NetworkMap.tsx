import { useMemo } from "react";
import { useGameStore } from "../game/store";
import { evaluate } from "../model/evaluate";
import type { Violation } from "../model/types";

/**
 * 組立説明書スタイルのSVGネットワーク図（signature要素）。
 * ノード=単色線画アイコン、アーク=点線+矢印、フロー量=線の太さ。
 * 制約違反アークはオレンジ点滅、MIP解適用時は青で stagger 描画。
 */

const W = 860;
const H = 500;
const SITE_X = 110;
const FACTORY_X = 430;
const RETAIL_X = 750;
const siteY = [100, 250, 400];
const factoryY = [175, 335];
const retailY = [70, 190, 310, 430];

function TreeIcon({ x, y, stroke }: { x: number; y: number; stroke: string }) {
  return (
    <g stroke={stroke} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round">
      <path d={`M${x} ${y - 26} L${x - 13} ${y - 6} L${x - 6} ${y - 6} L${x - 16} ${y + 12} L${x + 16} ${y + 12} L${x + 6} ${y - 6} L${x + 13} ${y - 6} Z`} />
      <line x1={x} y1={y + 12} x2={x} y2={y + 22} />
    </g>
  );
}

function FactoryIcon({ x, y, stroke }: { x: number; y: number; stroke: string }) {
  return (
    <g stroke={stroke} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round">
      <path d={`M${x - 20} ${y + 16} L${x - 20} ${y - 8} L${x - 6} ${y + 2} L${x - 6} ${y - 8} L${x + 8} ${y + 2} L${x + 8} ${y - 14} L${x + 20} ${y - 14} L${x + 20} ${y + 16} Z`} />
      <line x1={x + 11} y1={y - 14} x2={x + 11} y2={y - 24} />
    </g>
  );
}

function StoreIcon({ x, y, stroke }: { x: number; y: number; stroke: string }) {
  return (
    <g stroke={stroke} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round">
      <path d={`M${x - 16} ${y - 6} L${x - 16} ${y + 16} L${x + 16} ${y + 16} L${x + 16} ${y - 6}`} />
      <path d={`M${x - 20} ${y - 6} L${x - 16} ${y - 16} L${x + 16} ${y - 16} L${x + 20} ${y - 6} Z`} />
      <rect x={x - 5} y={y + 4} width={10} height={12} />
    </g>
  );
}

interface ArcProps {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  flow: number;
  maxFlow: number;
  color: string;
  violated: boolean;
  mip: boolean;
  delay: number;
  label: string;
}

function Arc({ x1, y1, x2, y2, flow, maxFlow, color, violated, mip, delay, label }: ArcProps) {
  const width = flow > 0 ? 1.5 + (flow / maxFlow) * 9 : 1;
  const stroke = violated ? "var(--color-warn)" : flow > 0 ? color : "#c9c2b4";
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  return (
    <g>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={stroke}
        strokeWidth={width}
        strokeDasharray={flow > 0 ? "none" : "5 5"}
        className={violated ? "arc-violation" : mip && flow > 0 ? "arc-mip" : undefined}
        style={mip ? { animationDelay: `${delay}ms` } : undefined}
        markerEnd={flow > 0 ? undefined : undefined}
      />
      {flow > 0 && (
        <>
          {/* 矢印（進行方向） */}
          <polygon
            points={`${mx + 8},${my} ${mx - 4},${my - 5} ${mx - 4},${my + 5}`}
            transform={`rotate(${(Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI}, ${mx}, ${my})`}
            fill={stroke}
          />
          <text
            x={mx}
            y={my - 10}
            textAnchor="middle"
            className="tnum"
            fontSize={11}
            fill="var(--color-ink)"
          >
            {label}
          </text>
        </>
      )}
    </g>
  );
}

export default function NetworkMap() {
  const { instance, solution, ctx, solverKind } = useGameStore();
  const breakdown = useMemo(() => evaluate(instance, solution, ctx), [instance, solution, ctx]);

  const violatedArcs = new Set(
    breakdown.violations.filter((v: Violation) => v.kind === "truckLoad").map((v) => v.target),
  );
  const violatedSites = new Set(
    breakdown.violations.filter((v) => v.kind === "supply").map((v) => v.target),
  );
  const violatedFactories = new Set(
    breakdown.violations
      .filter((v) => v.kind === "capacity" || v.kind === "inventory")
      .map((v) => v.target),
  );

  const maxRaw = Math.max(...instance.sites.map((s) => s.supply));
  const maxProd = Math.max(
    instance.truckCap * 4,
    ...instance.retailers.map((r) => ctx.demand[r.id] ?? r.demand),
  );
  const isMip = solverKind === "mip";
  let mipDelay = 0;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto select-none"
      role="img"
      aria-label="サプライチェーンネットワーク図"
    >
      {/* 原木アーク S→F */}
      {instance.sites.map((s, si) =>
        instance.factories.map((f, fi) => {
          const flow = solution.x[s.id]?.[f.id] ?? 0;
          mipDelay += 40;
          return (
            <Arc
              key={`${s.id}-${f.id}`}
              x1={SITE_X + 45}
              y1={siteY[si]}
              x2={FACTORY_X - 45}
              y2={factoryY[fi]}
              flow={flow}
              maxFlow={maxRaw}
              color="var(--color-forest)"
              violated={violatedSites.has(s.id) && flow > 0}
              mip={isMip}
              delay={mipDelay}
              label={`${Math.round(flow)}m³`}
            />
          );
        }),
      )}
      {/* 製品アーク F→R */}
      {instance.factories.map((f, fi) =>
        instance.retailers.map((r, ri) => {
          const flow = solution.y[f.id]?.[r.id] ?? 0;
          const z = solution.z[f.id]?.[r.id] ?? 0;
          mipDelay += 40;
          return (
            <Arc
              key={`${f.id}-${r.id}`}
              x1={FACTORY_X + 45}
              y1={factoryY[fi]}
              x2={RETAIL_X - 45}
              y2={retailY[ri]}
              flow={flow}
              maxFlow={maxProd}
              color={isMip ? "var(--color-blueprint)" : "var(--color-ink)"}
              violated={violatedArcs.has(`${f.id}-${r.id}`)}
              mip={isMip}
              delay={mipDelay}
              label={`${Math.round(flow)}u/${z}台`}
            />
          );
        }),
      )}

      {/* 伐採所ノード */}
      {instance.sites.map((s, i) => (
        <g key={s.id}>
          <TreeIcon
            x={SITE_X}
            y={siteY[i] - 8}
            stroke={violatedSites.has(s.id) ? "var(--color-warn)" : "var(--color-forest)"}
          />
          <text x={SITE_X} y={siteY[i] + 34} textAnchor="middle" fontSize={13} fontWeight={600}>
            {s.name}
          </text>
          <text x={SITE_X} y={siteY[i] + 50} textAnchor="middle" fontSize={11} className="tnum" fill="#6b665c">
            ≤{s.supply}m³ ¥{s.harvestCost}
          </text>
        </g>
      ))}
      {/* 工場ノード */}
      {instance.factories.map((f, i) => {
        const inv0 = ctx.inv0[f.id] ?? 0;
        const cap = ctx.invCap[f.id] ?? f.invCap;
        const capReduced = cap < f.invCap;
        return (
          <g key={f.id}>
            <FactoryIcon
              x={FACTORY_X}
              y={factoryY[i] - 10}
              stroke={violatedFactories.has(f.id) ? "var(--color-warn)" : "var(--color-ink)"}
            />
            <text x={FACTORY_X} y={factoryY[i] + 30} textAnchor="middle" fontSize={13} fontWeight={600}>
              {f.name}
            </text>
            <text x={FACTORY_X} y={factoryY[i] + 46} textAnchor="middle" fontSize={11} className="tnum" fill="#6b665c">
              能力{f.capacity}u 在庫{inv0}/{cap}u
            </text>
            {capReduced && (
              <text x={FACTORY_X} y={factoryY[i] + 60} textAnchor="middle" fontSize={11} fill="var(--color-warn)">
                ⚠ 容量制限中
              </text>
            )}
          </g>
        );
      })}
      {/* 販売店ノード */}
      {instance.retailers.map((r, i) => {
        const demand = ctx.demand[r.id] ?? r.demand;
        const spiked = demand > r.demand * 1.5;
        const shortage = breakdown.shortage[r.id] ?? 0;
        return (
          <g key={r.id}>
            <StoreIcon
              x={RETAIL_X}
              y={retailY[i] - 8}
              stroke={spiked ? "var(--color-warn)" : "var(--color-ink)"}
            />
            <text x={RETAIL_X} y={retailY[i] + 34} textAnchor="middle" fontSize={13} fontWeight={600}>
              {r.name}
            </text>
            <text x={RETAIL_X} y={retailY[i] + 50} textAnchor="middle" fontSize={11} className="tnum" fill={shortage > 0 ? "var(--color-warn)" : "#6b665c"}>
              需要{demand}u{shortage > 0 ? ` 欠品${Math.ceil(shortage)}u` : ""}
              {spiked ? " 🔥" : ""}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

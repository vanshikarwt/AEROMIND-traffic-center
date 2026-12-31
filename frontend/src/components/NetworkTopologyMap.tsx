"use client";

import React from "react";
import { GridNodeTelemetry } from "@/lib/api";
import { Badge, Card, cn } from "@/components/ui/primitives";

interface NetworkTopologyMapProps {
  nodes: GridNodeTelemetry[];
  selectedId: number | null;
  onSelectNode: (intersectionId: number) => void;
  greenCorridorPath: number[] | null;
}

const NODE_POSITIONS: Record<number, { x: number; y: number; code: string; short: string }> = {
  1: { x: 22, y: 28, code: "INT-A", short: "Broadway & 42nd" },
  2: { x: 40, y: 68, code: "INT-B", short: "5th Ave & 34th" },
  3: { x: 68, y: 56, code: "INT-C", short: "FDR & E 34th" },
  4: { x: 55, y: 22, code: "INT-D", short: "Madison & 57th" },
  5: { x: 82, y: 74, code: "INT-E", short: "Lexington & 86th" },
  6: { x: 16, y: 70, code: "INT-F", short: "7th Ave & 23rd" },
};

const EDGES = [
  { from: 1, to: 2, travel: "45s" },
  { from: 1, to: 4, travel: "60s" },
  { from: 2, to: 3, travel: "45s" },
  { from: 3, to: 5, travel: "45s" },
  { from: 4, to: 5, travel: "60s" },
  { from: 4, to: 6, travel: "45s" },
  { from: 5, to: 6, travel: "45s" },
  { from: 6, to: 1, travel: "45s" },
];

function getNodeColor(node?: GridNodeTelemetry): string {
  if (!node || !node.has_recent_telemetry) return "#94A3B8";
  switch (node.congestion_level) {
    case "Low":
      return "#397C83";
    case "Medium":
      return "#D97706";
    case "Heavy":
      return "#EA580C";
    case "Critical":
      return "#E11D48";
    default:
      return "#397C83";
  }
}

function isEdgeInCorridor(from: number, to: number, path: number[] | null): boolean {
  if (!path || path.length < 2) return false;
  for (let i = 0; i < path.length - 1; i++) {
    if (path[i] === from && path[i + 1] === to) return true;
  }
  return false;
}

export default function NetworkTopologyMap({
  nodes,
  selectedId,
  onSelectNode,
  greenCorridorPath,
}: NetworkTopologyMapProps) {
  const selectedNode = nodes.find((n) => n.intersection_id === selectedId) || null;

  return (
    <Card className="flex flex-col gap-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold tracking-tight text-aero-primary">
            Network topology
          </h3>
          <p className="mt-0.5 text-sm text-aero-muted">
            Interactive directed simulation graph with congestion status and corridor routing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {greenCorridorPath && greenCorridorPath.length > 1 ? (
            <Badge tone="accent">
              Simulated corridor:{" "}
              {greenCorridorPath.map((id) => `INT-${String.fromCharCode(64 + id)}`).join(" → ")}
            </Badge>
          ) : (
            <Badge tone="neutral">No active corridor</Badge>
          )}
        </div>
      </div>

      {/* Light architectural blueprint canvas */}
      <div
        className="relative aspect-[16/9] min-h-[290px] w-full overflow-hidden rounded-card border border-aero-border bg-[#F8FAFB]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(130, 150, 170, 0.28) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <marker
              id="topo-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="3.5"
              markerHeight="3.5"
              orient="auto"
            >
              <path d="M 0 1 L 8 5 L 0 9 z" fill="#8296AA" />
            </marker>
            <marker
              id="topo-arrow-active"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="4"
              markerHeight="4"
              orient="auto"
            >
              <path d="M 0 1 L 8 5 L 0 9 z" fill="#397C83" />
            </marker>
          </defs>

          {EDGES.map((edge) => {
            const p1 = NODE_POSITIONS[edge.from];
            const p2 = NODE_POSITIONS[edge.to];
            if (!p1 || !p2) return null;
            const active = isEdgeInCorridor(edge.from, edge.to, greenCorridorPath);
            // Shorten line slightly so arrowhead doesn't sit under the node circle
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy) || 1;
            const pad = 5.2;
            const x1 = p1.x + (dx / len) * 4;
            const y1 = p1.y + (dy / len) * 4;
            const x2 = p2.x - (dx / len) * pad;
            const y2 = p2.y - (dy / len) * pad;

            return (
              <g key={`${edge.from}-${edge.to}`}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={active ? "#397C83" : "#CBD5E1"}
                  strokeWidth={active ? 1.1 : 0.6}
                  markerEnd={active ? "url(#topo-arrow-active)" : "url(#topo-arrow)"}
                />
                {active && (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#FFFFFF"
                    strokeWidth="0.45"
                    className="aero-route-dash"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {/* Interactive node buttons */}
        {Object.entries(NODE_POSITIONS).map(([idStr, pos]) => {
          const id = Number(idStr);
          const node = nodes.find((n) => n.intersection_id === id);
          const isSelected = selectedId === id;
          const color = getNodeColor(node);
          const inCorridor = Boolean(greenCorridorPath?.includes(id));

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectNode(id)}
              aria-pressed={isSelected}
              aria-label={`Select ${pos.code} (${node?.name || pos.short})`}
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              className={cn(
                "absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border bg-aero-surface px-2.5 py-1.5 shadow-soft transition-all duration-150 hover:scale-105 hover:shadow-soft-hover",
                isSelected
                  ? "z-20 border-aero-primary ring-2 ring-aero-accent/40"
                  : inCorridor
                  ? "z-10 border-aero-accent"
                  : "border-aero-border"
              )}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <span className="font-mono text-[11px] font-bold text-aero-primary">
                  {pos.code}
                </span>
              </span>
              <span className="hidden whitespace-nowrap text-[10px] text-aero-muted sm:block">
                {node?.has_recent_telemetry ? `${Math.round(node.density_percentage)}%` : "No data"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom bar: Legend + Selected summary */}
      <div className="flex flex-col justify-between gap-3 border-t border-aero-border pt-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-aero-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-aero-accent" /> Low
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> Medium
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-600" /> Heavy
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> Critical
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> No data
          </span>
        </div>

        {selectedNode ? (
          <div className="text-xs font-medium text-aero-primary">
            Selected:{" "}
            <span className="font-semibold">{selectedNode.name}</span>{" "}
            <span className="text-aero-muted">
              ({selectedNode.has_recent_telemetry
                ? `${selectedNode.vehicle_count} vehicles · ${Math.round(selectedNode.density_percentage)}%`
                : "awaiting telemetry"})
            </span>
          </div>
        ) : (
          <span className="text-xs text-aero-muted">Click any node to inspect</span>
        )}
      </div>
    </Card>
  );
}

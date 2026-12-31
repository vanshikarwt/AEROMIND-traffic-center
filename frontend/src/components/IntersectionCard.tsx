"use client";

import React from "react";
import { ArrowRight, Car, Gauge, MapPin } from "lucide-react";
import {
  GridNodeTelemetry,
  IntersectionSummary,
  getDataSourceLabel,
} from "@/lib/api";
import { Badge, BadgeTone, Card, cn } from "@/components/ui/primitives";

interface IntersectionCardProps {
  node: GridNodeTelemetry;
  details?: IntersectionSummary;
  isSelected?: boolean;
  onViewDetails: (intersectionId: number) => void;
}

const CARD_PALETTES = [
  { bg: "from-[#183447] via-[#264D63] to-[#397C83]", road: "rgba(255,255,255,0.22)" },
  { bg: "from-[#274659] via-[#40677C] to-[#8296AA]", road: "rgba(255,255,255,0.24)" },
  { bg: "from-[#1F3F52] via-[#31626C] to-[#5B8E93]", road: "rgba(255,255,255,0.22)" },
  { bg: "from-[#162F40] via-[#2C4F64] to-[#6A889B]", road: "rgba(255,255,255,0.22)" },
  { bg: "from-[#2B4354] via-[#476275] to-[#7F94A6]", road: "rgba(255,255,255,0.22)" },
  { bg: "from-[#1A3B48] via-[#2E626A] to-[#608F96]", road: "rgba(255,255,255,0.22)" },
];

function getStatusTone(status: GridNodeTelemetry["status"]): BadgeTone {
  switch (status) {
    case "active":
      return "success";
    case "congested":
      return "danger";
    case "maintenance":
      return "warning";
    default:
      return "neutral";
  }
}

function getSourceTone(node: GridNodeTelemetry): BadgeTone {
  if (!node.has_recent_telemetry || node.data_source === "insufficient_data") {
    return "neutral";
  }
  if (node.data_source === "yolo" && !node.is_simulated) {
    return "accent";
  }
  return "info";
}

function getCongestionBarColor(node: GridNodeTelemetry): string {
  if (!node.has_recent_telemetry) return "bg-slate-300";
  switch (node.congestion_level) {
    case "Critical":
      return "bg-rose-500";
    case "Heavy":
      return "bg-orange-500";
    case "Medium":
      return "bg-amber-500";
    default:
      return "bg-aero-accent";
  }
}

export default function IntersectionCard({
  node,
  details,
  isSelected = false,
  onViewDetails,
}: IntersectionCardProps) {
  const palette = CARD_PALETTES[(node.intersection_id - 1) % CARD_PALETTES.length];
  const nodeCode = `INT-${String.fromCharCode(64 + node.intersection_id)}`;
  const locationLabel = details
    ? `${details.latitude.toFixed(4)}° N, ${Math.abs(details.longitude).toFixed(4)}° ${
        details.longitude >= 0 ? "E" : "W"
      }`
    : `Node ${nodeCode}`;

  const sourceLabel = getDataSourceLabel(node.data_source, node.is_simulated);
  const densityValue = node.has_recent_telemetry
    ? Math.max(0, Math.min(100, Math.round(node.density_percentage)))
    : 0;

  return (
    <Card
      interactive
      className={cn(
        "group flex flex-col overflow-hidden",
        isSelected && "ring-2 ring-aero-accent ring-offset-2 ring-offset-aero-bg"
      )}
    >
      {/* Clean architectural city-grid visual header */}
      <div className={cn("relative h-36 w-full overflow-hidden bg-gradient-to-br", palette.bg)}>
        <svg
          viewBox="0 0 360 150"
          className="h-full w-full opacity-90 transition-transform duration-300 group-hover:scale-[1.03]"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          {/* Soft city block geometry */}
          <rect x="24" y="18" width="90" height="44" rx="8" fill="rgba(255,255,255,0.10)" />
          <rect x="134" y="18" width="104" height="44" rx="8" fill="rgba(255,255,255,0.07)" />
          <rect x="256" y="18" width="84" height="44" rx="8" fill="rgba(255,255,255,0.11)" />
          <rect x="24" y="88" width="90" height="46" rx="8" fill="rgba(255,255,255,0.08)" />
          <rect x="134" y="88" width="104" height="46" rx="8" fill="rgba(255,255,255,0.12)" />
          <rect x="256" y="88" width="84" height="46" rx="8" fill="rgba(255,255,255,0.08)" />
          {/* Arterial roadways */}
          <line x1="0" y1="75" x2="360" y2="75" stroke={palette.road} strokeWidth="14" />
          <line x1="124" y1="0" x2="124" y2="150" stroke={palette.road} strokeWidth="12" />
          <line x1="247" y1="0" x2="247" y2="150" stroke={palette.road} strokeWidth="10" />
          <line
            x1="0"
            y1="75"
            x2="360"
            y2="75"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1.5"
            strokeDasharray="8 8"
          />
          {/* Node highlight pin */}
          <circle cx="124" cy="75" r="14" fill="rgba(255,255,255,0.2)" />
          <circle cx="124" cy="75" r="6" fill="#FFFFFF" />
        </svg>

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#183447]/65 via-transparent to-transparent" />

        <div className="absolute left-3.5 top-3.5 flex items-center gap-1.5">
          <span className="rounded-full bg-white/90 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-aero-primary shadow-sm backdrop-blur-sm">
            {nodeCode}
          </span>
        </div>

        <div className="absolute right-3.5 top-3.5">
          <Badge tone={getStatusTone(node.status)} className="capitalize shadow-sm backdrop-blur-sm">
            {node.status}
          </Badge>
        </div>

        <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center gap-1.5 text-xs font-medium text-white/95">
          <MapPin className="h-3.5 w-3.5 flex-shrink-0 text-white/85" aria-hidden="true" />
          <span className="truncate">{locationLabel}</span>
        </div>
      </div>

      {/* Card body */}
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-aero-text">
            {node.name}
          </h3>
          <Badge tone={getSourceTone(node)} className="flex-shrink-0 text-[10px]">
            {sourceLabel}
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-aero-bg px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-aero-muted">
              <Car className="h-3.5 w-3.5 text-aero-secondary" aria-hidden="true" />
              Vehicles
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums text-aero-primary">
              {node.has_recent_telemetry ? node.vehicle_count : "—"}
            </div>
          </div>

          <div className="rounded-xl bg-aero-bg px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-aero-muted">
              <Gauge className="h-3.5 w-3.5 text-aero-secondary" aria-hidden="true" />
              Congestion
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums text-aero-primary">
              {node.has_recent_telemetry ? `${densityValue}%` : "—"}
            </div>
          </div>
        </div>

        {/* Soft congestion progress bar */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-aero-muted">
            <span>
              {node.has_recent_telemetry ? `${node.congestion_level} load` : "Awaiting telemetry"}
            </span>
            {node.predicted_incoming_vehicles > 0 && (
              <span className="font-medium text-aero-accent">
                +{node.predicted_incoming_vehicles.toFixed(1)} incoming
              </span>
            )}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-aero-soft">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-300",
                getCongestionBarColor(node)
              )}
              style={{ width: `${densityValue}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onViewDetails(node.intersection_id)}
          className="mt-auto inline-flex w-full items-center justify-between rounded-xl border border-aero-border bg-aero-surface px-4 py-2.5 text-sm font-medium text-aero-primary transition-colors hover:border-aero-accent/40 hover:bg-aero-soft/60"
        >
          <span>View details</span>
          <ArrowRight
            className="h-4 w-4 text-aero-accent transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </button>
      </div>
    </Card>
  );
}

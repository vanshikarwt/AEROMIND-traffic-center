"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Car,
  Clock,
  Gauge,
  History,
  MapPin,
  RefreshCw,
  Siren,
  TrafficCone,
} from "lucide-react";
import {
  GridNodeTelemetry,
  IntersectionSummary,
  SignalStateResponse,
  TrafficLog,
  api,
  getDataSourceLabel,
} from "@/lib/api";
import {
  Badge,
  BadgeTone,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  cn,
} from "@/components/ui/primitives";

interface IntersectionDetailViewProps {
  intersectionId: number;
  node?: GridNodeTelemetry;
  details?: IntersectionSummary;
  onBack: () => void;
  onOpenSignals?: () => void;
}

function getStatusTone(status?: string): BadgeTone {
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

function getCongestionTone(level?: string): BadgeTone {
  switch (level) {
    case "Critical":
    case "Heavy":
      return "danger";
    case "Medium":
      return "warning";
    case "Low":
      return "accent";
    default:
      return "neutral";
  }
}

export default function IntersectionDetailView({
  intersectionId,
  node,
  details,
  onBack,
  onOpenSignals,
}: IntersectionDetailViewProps) {
  const [signalState, setSignalState] = useState<SignalStateResponse | null>(null);
  const [logs, setLogs] = useState<TrafficLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [signalRes, logsRes] = await Promise.all([
        api.signalState(intersectionId),
        api.intersectionLogs(intersectionId, 20),
      ]);
      setSignalState(signalRes);
      setLogs(logsRes);
    } catch (err: any) {
      setError(err?.message || "Unable to load intersection details.");
    } finally {
      setLoading(false);
    }
  }, [intersectionId]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const nodeCode = `INT-${String.fromCharCode(64 + intersectionId)}`;
  const displayName =
    details?.name || node?.name || signalState?.intersection_name || `Intersection ${nodeCode}`;
  const status = details?.status || node?.status || "active";
  const densityValue = node?.has_recent_telemetry
    ? Math.max(0, Math.min(100, Math.round(node.density_percentage)))
    : 0;
  const maxLaneScore = Math.max(
    1,
    ...(signalState?.lanes.map((lane) => lane.priority_score) || [1])
  );

  return (
    <div className="flex flex-col gap-6 animate-fade-in">
      {/* Top navigation & title */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex w-fit items-center gap-1.5 rounded-full border border-aero-border bg-aero-surface px-3 py-1.5 text-xs font-medium text-aero-primary transition-colors hover:bg-aero-soft"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to intersections
          </button>

          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-aero-primary px-3 py-0.5 font-mono text-xs font-semibold text-white">
              {nodeCode}
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-aero-primary sm:text-3xl">
              {displayName}
            </h1>
            <Badge tone={getStatusTone(status)} className="capitalize">
              {status}
            </Badge>
          </div>

          {details && (
            <p className="inline-flex items-center gap-1.5 text-sm text-aero-muted">
              <MapPin className="h-4 w-4 text-aero-secondary" aria-hidden="true" />
              {details.latitude.toFixed(5)}° N, {Math.abs(details.longitude).toFixed(5)}°{" "}
              {details.longitude >= 0 ? "E" : "W"}
            </p>
          )}
        </div>

        <Button variant="secondary" size="sm" onClick={loadDetails} disabled={loading}>
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh details
        </Button>
      </div>

      {/* Current telemetry KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-aero-muted">
            <span>Vehicle count</span>
            <Car className="h-4 w-4 text-aero-accent" aria-hidden="true" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums text-aero-primary">
            {node?.has_recent_telemetry ? node.vehicle_count : "—"}
          </div>
          <p className="mt-1 text-xs text-aero-muted">
            {node?.has_recent_telemetry ? "Latest logged snapshot" : "No logs recorded yet"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-aero-muted">
            <span>Congestion</span>
            <Gauge className="h-4 w-4 text-aero-accent" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold tabular-nums text-aero-primary">
              {node?.has_recent_telemetry ? `${densityValue}%` : "—"}
            </span>
            {node?.has_recent_telemetry && (
              <Badge tone={getCongestionTone(node.congestion_level)}>
                {node.congestion_level}
              </Badge>
            )}
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-aero-soft">
            <div
              className="h-full rounded-full bg-aero-accent transition-all duration-300"
              style={{ width: `${densityValue}%` }}
            />
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-aero-muted">
            <span>Data source</span>
            <TrafficCone className="h-4 w-4 text-aero-accent" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <Badge
              tone={
                node && node.data_source === "yolo" && !node.is_simulated
                  ? "accent"
                  : node?.has_recent_telemetry
                  ? "info"
                  : "neutral"
              }
            >
              {node
                ? getDataSourceLabel(node.data_source, node.is_simulated)
                : "Awaiting data"}
            </Badge>
          </div>
          <p className="mt-2 text-xs text-aero-muted">
            {node?.is_simulated ? "Includes simulated values" : "Observed detection source"}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-aero-muted">
            <span>Incoming flow (est.)</span>
            <Clock className="h-4 w-4 text-aero-accent" aria-hidden="true" />
          </div>
          <div className="mt-2 text-3xl font-bold tabular-nums text-aero-primary">
            {node ? node.predicted_incoming_vehicles.toFixed(1) : "—"}
          </div>
          <p className="mt-1 text-xs text-aero-muted">Simulated 5-minute propagation</p>
        </Card>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadDetails} />
      ) : loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="p-6 lg:col-span-5">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="mt-4 h-20 w-full" />
            <Skeleton className="mt-4 h-36 w-full" />
          </Card>
          <Card className="p-6 lg:col-span-7">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-4 h-56 w-full" />
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Signal Recommendation */}
          <Card className="flex flex-col gap-4 p-6 lg:col-span-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-aero-primary">
                  Signal recommendation
                </h2>
                <p className="mt-0.5 text-xs text-aero-muted">
                  Simulated advisory — not connected to live hardware.
                </p>
              </div>
              <Badge tone="info">Simulated</Badge>
            </div>

            {signalState?.override_active && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                <Siren className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                <span>
                  Override active
                  {signalState.override_vehicle_type
                    ? `: ${signalState.override_vehicle_type}`
                    : ""}
                </span>
              </div>
            )}

            {signalState ? (
              <>
                <div className="flex items-center justify-between rounded-2xl bg-aero-bg p-4">
                  <div>
                    <span className="text-xs font-medium text-aero-muted">
                      Recommended green lane
                    </span>
                    <div className="mt-0.5 text-base font-bold text-aero-primary">
                      {signalState.current_green_lane}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-medium text-aero-muted">Duration</span>
                    <div className="mt-0.5 font-mono text-2xl font-bold text-aero-accent">
                      {signalState.green_time_seconds}s
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  {signalState.lanes.map((lane) => {
                    const isGreen = lane.lane_name === signalState.current_green_lane;
                    const widthPct = Math.max(
                      6,
                      Math.min(100, (lane.priority_score / maxLaneScore) * 100)
                    );
                    return (
                      <div key={lane.lane_name} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-xs">
                          <span
                            className={cn(
                              "font-medium",
                              isGreen ? "text-aero-primary" : "text-aero-muted"
                            )}
                          >
                            {lane.lane_name}
                          </span>
                          <span className="font-mono text-aero-muted">
                            {lane.priority_score.toFixed(1)} pts
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-aero-soft">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              isGreen ? "bg-aero-accent" : "bg-aero-secondary/60"
                            )}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <p className="rounded-xl bg-aero-soft/60 px-3 py-2 text-xs leading-relaxed text-aero-muted">
                  {signalState.recommendation_note}
                </p>

                {onOpenSignals && (
                  <Button variant="secondary" size="sm" onClick={onOpenSignals}>
                    Open full signal simulation
                  </Button>
                )}
              </>
            ) : (
              <EmptyState
                title="No recommendation available"
                description="Signal simulation data could not be loaded for this intersection."
              />
            )}
          </Card>

          {/* Historical Traffic Logs */}
          <Card className="flex flex-col gap-4 p-6 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-semibold text-aero-primary">
                  <History className="h-4 w-4 text-aero-accent" aria-hidden="true" />
                  Historical telemetry logs
                </h2>
                <p className="mt-0.5 text-xs text-aero-muted">
                  Most recent {logs.length} records returned by the backend database.
                </p>
              </div>
            </div>

            {logs.length === 0 ? (
              <EmptyState
                icon={<History className="h-5 w-5" aria-hidden="true" />}
                title="No historical logs yet"
                description="Upload a traffic video feed for this intersection to record real or simulated observations."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-aero-border text-[11px] font-semibold uppercase tracking-wider text-aero-muted">
                      <th className="py-2.5 pr-3">Timestamp</th>
                      <th className="py-2.5 pr-3">Vehicles</th>
                      <th className="py-2.5 pr-3">Density</th>
                      <th className="py-2.5 pr-3">Level</th>
                      <th className="py-2.5">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-aero-border/70">
                    {logs.map((log) => (
                      <tr key={log.id} className="hover:bg-aero-bg/70">
                        <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-aero-muted">
                          {new Date(log.timestamp).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold tabular-nums text-aero-primary">
                          {log.vehicle_count}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums text-aero-text">
                          {log.density_percentage !== null
                            ? `${log.density_percentage.toFixed(1)}%`
                            : `${(log.density * 100).toFixed(1)}%`}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge tone={getCongestionTone(log.congestion_level)}>
                            {log.congestion_level}
                          </Badge>
                        </td>
                        <td className="py-2.5">
                          <Badge
                            tone={
                              log.data_source === "yolo" && !log.is_simulated
                                ? "accent"
                                : "info"
                            }
                          >
                            {getDataSourceLabel(log.data_source, log.is_simulated)}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

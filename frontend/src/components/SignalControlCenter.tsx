"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Info, RefreshCw, Siren } from "lucide-react";
import { DataSource, LaneData, api, getDataSourceLabel } from "@/lib/api";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Skeleton,
  cn,
} from "@/components/ui/primitives";

const INTERSECTION_OPTIONS = [
  { id: 1, label: "INT-A (Broadway & 42nd)" },
  { id: 2, label: "INT-B (5th Ave & 34th)" },
  { id: 3, label: "INT-C (FDR Drive & E 34th)" },
  { id: 4, label: "INT-D (Madison Ave & 57th)" },
  { id: 5, label: "INT-E (Lexington & 86th)" },
  { id: 6, label: "INT-F (7th Ave & 23rd St)" },
];

export default function SignalControlCenter() {
  const [selectedId, setSelectedId] = useState<number>(1);
  const [activeLane, setActiveLane] = useState<string>("Northbound (L1)");
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [cycleDuration, setCycleDuration] = useState<number>(60);
  const [lanes, setLanes] = useState<LaneData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [intersectionName, setIntersectionName] = useState<string>("Intersection A");
  const [overrideActive, setOverrideActive] = useState<boolean>(false);
  const [overrideVehicle, setOverrideVehicle] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<DataSource>("insufficient_data");
  const [note, setNote] = useState<string>(
    "Simulated recommendation only; not connected to live signal hardware."
  );

  const fetchSignalState = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.signalState(id);
      setIntersectionName(data.intersection_name);
      setActiveLane(data.current_green_lane);
      setTimeLeft(data.green_time_seconds);
      setCycleDuration(Math.max(15, data.green_time_seconds));
      setOverrideActive(data.override_active);
      setOverrideVehicle(data.override_vehicle_type);
      setDataSource(data.data_source);
      setNote(data.recommendation_note);
      setLanes(data.lanes);
    } catch (err: any) {
      setError(err?.message || "Unable to reach signal recommendation endpoint.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSignalState(selectedId);
  }, [selectedId, fetchSignalState]);

  useEffect(() => {
    if (loading || error) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [loading, error]);

  useEffect(() => {
    if (timeLeft === 0 && !loading && !error) {
      fetchSignalState(selectedId);
    }
  }, [timeLeft, loading, error, selectedId, fetchSignalState]);

  const getLaneByName = (name: string) => lanes.find((lane) => lane.lane_name === name);

  const getPhase = (laneName: string): "green" | "amber" | "red" => {
    if (activeLane !== laneName) return "red";
    if (timeLeft <= 3 && timeLeft > 0) return "amber";
    return "green";
  };

  const progress = Math.max(0, Math.min(1, timeLeft / Math.max(1, cycleDuration)));
  const circumference = 2 * Math.PI * 42;
  const maxScore = Math.max(1, ...lanes.map((l) => l.priority_score));

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-6 p-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-aero-border pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-aero-primary">
                {intersectionName}
              </h2>
              <Badge tone="info">Simulated advisory</Badge>
              <Badge tone={dataSource === "yolo" ? "accent" : "neutral"}>
                {getDataSourceLabel(dataSource, dataSource !== "yolo")}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-aero-muted">
              Recommended green phase:{" "}
              <span className="font-semibold text-aero-text">{activeLane}</span> ({cycleDuration}s)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="signal-select" className="sr-only">
              Select intersection
            </label>
            <select
              id="signal-select"
              value={selectedId}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="rounded-control border border-aero-border bg-aero-surface px-3 py-2 text-xs font-medium text-aero-text focus:border-aero-accent focus:outline-none"
            >
              {INTERSECTION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchSignalState(selectedId)}
              disabled={loading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </Button>
          </div>
        </div>

        {overrideActive && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800"
          >
            <Siren className="h-4 w-4 flex-shrink-0 text-rose-600" aria-hidden="true" />
            <span>
              Simulated emergency override active
              {overrideVehicle ? `: ${overrideVehicle}` : ""} — prioritizing{" "}
              <strong>{activeLane}</strong>.
            </span>
          </div>
        )}

        {error ? (
          <ErrorState
            title="Signal feed interrupted"
            message={error}
            onRetry={() => fetchSignalState(selectedId)}
          />
        ) : loading ? (
          <div className="flex flex-col items-center gap-6 py-6">
            <Skeleton className="h-64 w-full max-w-md rounded-panel" />
            <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-20 w-full" />
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Clean light intersection diagram */}
            <div className="relative mx-auto flex w-full max-w-lg items-center justify-center overflow-hidden rounded-panel border border-aero-border bg-[#F8FAFB] p-6 sm:p-8">
              {/* Subtle roadway cross */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 w-24 -translate-x-1/2 bg-aero-soft/90"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1/2 h-24 -translate-y-1/2 bg-aero-soft/90"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 border-l border-dashed border-aero-secondary/40"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 border-t border-dashed border-aero-secondary/40"
              />

              <div className="relative z-10 grid w-full grid-cols-3 items-center justify-items-center gap-4">
                <div />
                <SignalHead
                  label="North"
                  phase={getPhase("Northbound (L1)")}
                  count={getLaneByName("Northbound (L1)")?.vehicle_count}
                />
                <div />

                <SignalHead
                  label="West"
                  phase={getPhase("Westbound (L4)")}
                  count={getLaneByName("Westbound (L4)")?.vehicle_count}
                />

                {/* Central countdown ring */}
                <div
                  className="relative flex h-28 w-28 items-center justify-center rounded-full border border-aero-border bg-aero-surface shadow-soft"
                  aria-label={`Simulated countdown: ${timeLeft} seconds remaining`}
                >
                  <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke="#E2E8F0"
                      strokeWidth="5"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke={
                        overrideActive
                          ? "#E11D48"
                          : timeLeft <= 3
                          ? "#D97706"
                          : "#397C83"
                      }
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={circumference * (1 - progress)}
                      className="transition-all duration-700"
                    />
                  </svg>
                  <div className="flex flex-col items-center">
                    <span className="font-mono text-2xl font-bold tabular-nums text-aero-primary">
                      {timeLeft}s
                    </span>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-aero-muted">
                      Simulated
                    </span>
                  </div>
                </div>

                <SignalHead
                  label="East"
                  phase={getPhase("Eastbound (L3)")}
                  count={getLaneByName("Eastbound (L3)")?.vehicle_count}
                />

                <div />
                <SignalHead
                  label="South"
                  phase={getPhase("Southbound (L2)")}
                  count={getLaneByName("Southbound (L2)")?.vehicle_count}
                />
                <div />
              </div>
            </div>

            {/* Lane priority cards */}
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-aero-primary">Lane priority scores</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {lanes.map((lane) => {
                  const phase = getPhase(lane.lane_name);
                  const pct = Math.max(4, Math.min(100, (lane.priority_score / maxScore) * 100));
                  return (
                    <div
                      key={lane.lane_name}
                      className={cn(
                        "flex flex-col gap-2.5 rounded-2xl border p-4 transition-colors",
                        phase === "green"
                          ? "border-aero-accent/40 bg-aero-accent/5"
                          : phase === "amber"
                          ? "border-amber-300 bg-amber-50/60"
                          : "border-aero-border bg-aero-surface"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-aero-primary">
                          {lane.lane_name}
                        </span>
                        <Badge
                          tone={
                            phase === "green"
                              ? "success"
                              : phase === "amber"
                              ? "warning"
                              : "danger"
                          }
                          className="capitalize"
                        >
                          {phase}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs text-aero-muted">
                        <div>
                          <span className="block text-[10px] uppercase">Density</span>
                          <span className="font-semibold text-aero-text">{lane.density}%</span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase">Vehicles</span>
                          <span className="font-semibold text-aero-text">
                            {lane.vehicle_count}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase">Wait</span>
                          <span className="font-semibold text-aero-text">
                            {Math.round(lane.waiting_time)}s
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between text-[11px] text-aero-muted">
                          <span>Priority score</span>
                          <span className="font-mono font-semibold text-aero-primary">
                            {lane.priority_score.toFixed(1)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-aero-soft">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              phase === "green"
                                ? "bg-aero-accent"
                                : phase === "amber"
                                ? "bg-amber-500"
                                : "bg-aero-secondary/60"
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        <div className="flex items-start gap-2 rounded-xl bg-aero-bg px-3.5 py-2.5 text-xs text-aero-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-aero-accent" aria-hidden="true" />
          <span>{note}</span>
        </div>
      </Card>
    </div>
  );
}

function SignalHead({
  label,
  phase,
  count,
}: {
  label: string;
  phase: "green" | "amber" | "red";
  count?: number;
}) {
  return (
    <div
      className="flex flex-col items-center gap-1.5"
      aria-label={`${label} lane simulated signal: ${phase}`}
    >
      <div className="flex flex-col gap-1.5 rounded-2xl border border-aero-border bg-aero-surface p-2 shadow-soft">
        <span
          className={cn(
            "h-3.5 w-3.5 rounded-full transition-colors",
            phase === "red" ? "bg-rose-500 ring-2 ring-rose-200" : "bg-slate-200"
          )}
        />
        <span
          className={cn(
            "h-3.5 w-3.5 rounded-full transition-colors",
            phase === "amber" ? "bg-amber-400 ring-2 ring-amber-200" : "bg-slate-200"
          )}
        />
        <span
          className={cn(
            "h-3.5 w-3.5 rounded-full transition-colors",
            phase === "green" ? "bg-emerald-500 ring-2 ring-emerald-200" : "bg-slate-200"
          )}
        />
      </div>
      <span className="rounded-full bg-aero-surface px-2 py-0.5 text-[11px] font-semibold text-aero-primary shadow-sm">
        {label}
      </span>
      <span className="text-[10px] text-aero-muted">
        {count !== undefined ? `${count} veh` : "—"}
      </span>
    </div>
  );
}

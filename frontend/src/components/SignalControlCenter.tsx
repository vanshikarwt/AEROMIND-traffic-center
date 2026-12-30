"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Radio, RefreshCw, ShieldCheck, Siren } from "lucide-react";
import { DataSource, LaneData, api, getDataSourceLabel } from "@/lib/api";

const INTERSECTION_OPTIONS = [
  { id: 1, label: "INT-A" },
  { id: 2, label: "INT-B" },
  { id: 3, label: "INT-C" },
  { id: 4, label: "INT-D" },
  { id: 5, label: "INT-E" },
  { id: 6, label: "INT-F" },
];

export default function SignalControlCenter() {
  const [selectedId, setSelectedId] = useState<number>(1);
  const [activeLane, setActiveLane] = useState<string>("Northbound (L1)");
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [cycleDuration, setCycleDuration] = useState<number>(60);
  const [lanes, setLanes] = useState<Record<string, LaneData>>({});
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

      const mapped: Record<string, LaneData> = {};
      data.lanes.forEach((lane) => {
        mapped[lane.lane_name] = lane;
      });
      setLanes(mapped);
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

  const getLightState = (laneName: string) => {
    if (activeLane !== laneName) {
      return { red: true, yellow: false, green: false };
    }
    if (timeLeft <= 3 && timeLeft > 0) {
      return { red: false, yellow: true, green: false };
    }
    return { red: false, yellow: false, green: true };
  };

  const progress = Math.max(0, Math.min(1, timeLeft / Math.max(1, cycleDuration)));
  const circumference = 251.2;

  return (
    <div className="relative flex flex-col gap-4 overflow-hidden rounded-xl border border-slate-800 bg-[#0b1220]/80 p-5 shadow-xl backdrop-blur-md">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div>
          <h2 className="flex items-center gap-2 font-mono text-sm font-semibold uppercase tracking-wider text-slate-200">
            <Radio className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Adaptive Signal Simulation
          </h2>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            {intersectionName.toUpperCase()} {"//"} {getDataSourceLabel(dataSource, dataSource !== "yolo")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="signal-intersection" className="sr-only">
            Select intersection for signal recommendation
          </label>
          <select
            id="signal-intersection"
            value={selectedId}
            onChange={(e) => setSelectedId(Number(e.target.value))}
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            {INTERSECTION_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => fetchSignalState(selectedId)}
            disabled={loading}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-[10px] text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {overrideActive && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 font-mono text-[10px] font-semibold text-rose-200"
        >
          <Siren className="h-3.5 w-3.5 flex-shrink-0 text-rose-400" aria-hidden="true" />
          <span>
            Simulated override active{overrideVehicle ? `: ${overrideVehicle}` : ""} ({activeLane})
          </span>
        </div>
      )}

      <div className="relative flex min-h-[270px] flex-1 flex-col items-center justify-center py-2">
        {error && (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-lg bg-slate-950/95 p-4 text-center font-mono text-[11px]"
          >
            <AlertTriangle className="mb-2 h-7 w-7 text-rose-500" aria-hidden="true" />
            <span className="font-bold uppercase text-rose-300">Signal Feed Interrupted</span>
            <p className="mt-1 max-w-[260px] text-slate-400">{error}</p>
            <button
              type="button"
              onClick={() => fetchSignalState(selectedId)}
              className="mt-3 rounded-md border border-slate-700 bg-slate-900 px-3.5 py-1.5 font-semibold text-emerald-400 transition-colors hover:bg-slate-800"
            >
              Retry Connection
            </button>
          </div>
        )}

        <div className="relative grid w-full max-w-[320px] grid-cols-3 items-center justify-items-center gap-x-2 gap-y-4">
          <div />
          <LaneLightWidget
            direction="NORTH"
            data={lanes["Northbound (L1)"]}
            lightState={getLightState("Northbound (L1)")}
            overrideActive={overrideActive}
          />
          <div />

          <LaneLightWidget
            direction="WEST"
            data={lanes["Westbound (L4)"]}
            lightState={getLightState("Westbound (L4)")}
            overrideActive={overrideActive}
          />

          <div
            className="relative flex h-24 w-24 items-center justify-center rounded-full border border-slate-800 bg-slate-950/70 shadow-lg"
            aria-label={`Recommended green phase timer: ${timeLeft} seconds remaining`}
          >
            <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 96 96">
              <circle
                cx="48"
                cy="48"
                r="40"
                className="fill-none stroke-slate-900"
                strokeWidth="4"
              />
              <circle
                cx="48"
                cy="48"
                r="40"
                className={`fill-none transition-all duration-700 ${
                  overrideActive
                    ? "stroke-rose-500"
                    : timeLeft <= 3
                    ? "stroke-amber-400"
                    : "stroke-emerald-500"
                }`}
                strokeWidth="4"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - progress)}
              />
            </svg>
            <div className="flex flex-col items-center justify-center font-mono">
              <span
                className={`text-2xl font-bold leading-none tracking-tight ${
                  timeLeft <= 3 ? "text-amber-300" : "text-white"
                }`}
              >
                {timeLeft}s
              </span>
              <span className="mt-1 text-[8px] font-semibold uppercase text-slate-400">
                Simulated
              </span>
            </div>
          </div>

          <LaneLightWidget
            direction="EAST"
            data={lanes["Eastbound (L3)"]}
            lightState={getLightState("Eastbound (L3)")}
            overrideActive={overrideActive}
          />

          <div />
          <LaneLightWidget
            direction="SOUTH"
            data={lanes["Southbound (L2)"]}
            lightState={getLightState("Southbound (L2)")}
            overrideActive={overrideActive}
          />
          <div />
        </div>
      </div>

      <div className="flex flex-col gap-1 border-t border-slate-800/80 pt-3 font-mono text-[10px] text-slate-400">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            SIMULATED ADVISORY
          </span>
          <span>15–60s BOUNDS</span>
        </div>
        <p className="text-[10px] leading-relaxed text-slate-400">{note}</p>
      </div>
    </div>
  );
}

interface WidgetProps {
  direction: "NORTH" | "SOUTH" | "EAST" | "WEST";
  data?: LaneData;
  lightState: { red: boolean; yellow: boolean; green: boolean };
  overrideActive: boolean;
}

function LaneLightWidget({ direction, data, lightState, overrideActive }: WidgetProps) {
  return (
    <div className="flex w-full flex-col items-center gap-1.5">
      <div
        className="flex w-12 flex-col items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 p-2.5 shadow-md"
        aria-label={`${direction} signal: ${lightState.green ? "Green" : lightState.yellow ? "Yellow" : "Red"}`}
      >
        <div
          className={`h-4 w-4 rounded-full transition-colors ${
            lightState.red
              ? "border border-rose-400 bg-rose-500 shadow-[0_0_10px_rgba(239,68,68,0.7)]"
              : "border border-rose-900/50 bg-rose-950/30"
          }`}
        />
        <div
          className={`h-4 w-4 rounded-full transition-colors ${
            lightState.yellow
              ? "border border-amber-300 bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.7)]"
              : "border border-amber-900/30 bg-amber-950/20"
          }`}
        />
        <div
          className={`h-4 w-4 rounded-full transition-colors ${
            lightState.green
              ? `border border-emerald-300 bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.7)] ${
                  overrideActive && (data?.priority_score ?? 0) >= 900 ? "animate-strobe" : ""
                }`
              : "border border-emerald-900/50 bg-emerald-950/30"
          }`}
        />
      </div>

      <div className="flex flex-col items-center text-center font-mono">
        <span className="text-[9px] font-bold leading-none text-slate-300">{direction}</span>
        <span className="mt-1 text-[8px] text-slate-400">
          Score: {data ? data.priority_score.toFixed(1) : "—"}
        </span>
        <span className="text-[8px] text-slate-400">
          D: {data ? `${data.density}%` : "—"} · V: {data ? data.vehicle_count : "—"}
        </span>
      </div>
    </div>
  );
}

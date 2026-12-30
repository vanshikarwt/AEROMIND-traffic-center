"use client";

import React, { useState } from "react";
import { AlertTriangle, Flame, Loader2, Send, ShieldCheck } from "lucide-react";
import { ApiError, PreemptionStatus, api } from "@/lib/api";

interface EmergencyControlCenterProps {
  activePreemption: PreemptionStatus | null;
  greenCorridorPath: number[] | null;
  onOverrideTriggered: () => void;
  onRequireLogin?: () => void;
  token: string | null;
}

const INTERSECTIONS = [
  { id: 1, name: "Intersection A (Broadway)" },
  { id: 2, name: "Intersection B (5th Ave)" },
  { id: 3, name: "Intersection C (FDR Drive)" },
  { id: 4, name: "Intersection D (Madison Ave)" },
  { id: 5, name: "Intersection E (Lexington)" },
  { id: 6, name: "Intersection F (7th Ave)" },
];

const VEHICLE_TYPES = [
  "Ambulance (Simulated)",
  "Fire Truck (Simulated)",
  "Police Unit (Simulated)",
];

const formatNodeCode = (id: number) => `INT-${String.fromCharCode(64 + id)}`;

export default function EmergencyControlCenter({
  activePreemption,
  greenCorridorPath,
  onOverrideTriggered,
  onRequireLogin,
  token,
}: EmergencyControlCenterProps) {
  const [startNode, setStartNode] = useState<number>(1);
  const [endNode, setEndNode] = useState<number>(5);
  const [vehicleType, setVehicleType] = useState<string>(VEHICLE_TYPES[0]);
  const [loading, setLoading] = useState<boolean>(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleManualOverride = async () => {
    if (!token) {
      setErrorMsg("Sign in as a Traffic Operator or Admin to activate a simulated corridor.");
      onRequireLogin?.();
      return;
    }
    if (startNode === endNode) {
      setErrorMsg("Origin and destination intersections must be different.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const data = await api.activateGreenCorridor(
        {
          start_intersection_id: startNode,
          end_intersection_id: endNode,
          vehicle_type: vehicleType,
        },
        token
      );
      if (!data.path || data.path.length === 0) {
        throw new Error("No valid corridor route found between the selected intersections.");
      }
      setSuccessMsg(
        `Simulated corridor active: ${data.path.map(formatNodeCode).join(" → ")} (${data.total_travel_time_seconds}s est.)`
      );
      onOverrideTriggered();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setErrorMsg("Session expired or unauthorized. Please sign in again.");
          onRequireLogin?.();
        } else if (err.status === 403) {
          setErrorMsg("Forbidden: Requires Traffic Operator or Admin privileges.");
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg("Failed to activate simulated green corridor.");
      }
    } finally {
      setLoading(false);
    }
  };

  const activeNodeName = activePreemption
    ? INTERSECTIONS.find((i) => i.id === activePreemption.intersection_id)?.name ||
      formatNodeCode(activePreemption.intersection_id)
    : "";

  return (
    <div className="relative flex flex-col gap-4 overflow-hidden rounded-xl border border-slate-800 bg-[#0b1220]/80 p-5 shadow-xl backdrop-blur-md">
      {activePreemption && (
        <div className="pointer-events-none absolute inset-0 rounded-xl border border-rose-500/40" />
      )}

      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <h2 className="flex items-center gap-2 font-mono text-sm font-semibold uppercase tracking-wider text-slate-200">
          <Flame
            className={`h-4 w-4 ${activePreemption ? "text-rose-400" : "text-amber-400"}`}
            aria-hidden="true"
          />
          Emergency Corridor (Sim)
        </h2>
        <span className="rounded border border-amber-500/30 bg-amber-950/30 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-amber-300">
          Simulation
        </span>
      </div>

      {activePreemption ? (
        <div className="flex flex-col gap-3 rounded-lg border border-rose-900/50 bg-rose-950/20 p-4">
          <div className="flex items-center gap-2 rounded border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 font-mono text-xs font-bold text-rose-300">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span>SIMULATED PREEMPTION ACTIVE</span>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-rose-950/50 pt-3 font-mono text-[10px]">
            <div className="flex flex-col gap-0.5">
              <span className="text-[9px] uppercase text-slate-400">Vehicle</span>
              <span className="text-xs font-bold text-white">{activePreemption.vehicle_type}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[9px] uppercase text-slate-400">Origin Node</span>
              <span className="truncate font-bold text-slate-200">{activeNodeName}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[9px] uppercase text-slate-400">Target Lane</span>
              <span className="font-bold text-emerald-400">{activePreemption.lane}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[9px] uppercase text-slate-400">Triggered By</span>
              <span className="truncate font-bold text-slate-200">
                {activePreemption.triggered_by || "Operator"}
              </span>
            </div>
          </div>

          {greenCorridorPath && greenCorridorPath.length > 0 && (
            <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2.5 font-mono text-[10px]">
              <div className="mb-1 text-[9px] font-semibold uppercase text-slate-400">
                Active Route Sequence
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-bold text-emerald-400">
                {greenCorridorPath.map((id, index) => (
                  <React.Fragment key={`${id}-${index}`}>
                    <span className="rounded border border-emerald-500/30 bg-emerald-950/40 px-1.5 py-0.5">
                      {formatNodeCode(id)}
                    </span>
                    {index < greenCorridorPath.length - 1 && (
                      <span className="text-slate-500" aria-hidden="true">
                        →
                      </span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-800/80 bg-slate-950/40 p-4 py-6 text-center text-slate-400">
          <ShieldCheck className="h-8 w-8 text-emerald-500/70" aria-hidden="true" />
          <span className="font-mono text-xs font-bold uppercase text-emerald-400">
            No Active Override
          </span>
          <span className="max-w-[240px] font-mono text-[10px] leading-relaxed">
            Database-backed corridor simulation is idle. Not connected to physical traffic hardware.
          </span>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
          Activate Simulated Corridor
        </span>

        <div className="flex flex-col gap-1">
          <label htmlFor="corridor-vehicle" className="font-mono text-[9px] uppercase text-slate-400">
            Emergency Vehicle Type
          </label>
          <select
            id="corridor-vehicle"
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value)}
            className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 focus:border-rose-500 focus:outline-none"
          >
            {VEHICLE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="corridor-start" className="font-mono text-[9px] uppercase text-slate-400">
              Start Node
            </label>
            <select
              id="corridor-start"
              value={startNode}
              onChange={(e) => setStartNode(Number(e.target.value))}
              className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 focus:border-rose-500 focus:outline-none"
            >
              {INTERSECTIONS.map((node) => (
                <option key={node.id} value={node.id}>
                  {formatNodeCode(node.id)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="corridor-end" className="font-mono text-[9px] uppercase text-slate-400">
              Destination Node
            </label>
            <select
              id="corridor-end"
              value={endNode}
              onChange={(e) => setEndNode(Number(e.target.value))}
              className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 focus:border-rose-500 focus:outline-none"
            >
              {INTERSECTIONS.map((node) => (
                <option key={node.id} value={node.id}>
                  {formatNodeCode(node.id)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={handleManualOverride}
          disabled={loading}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-gradient-to-r from-rose-600 to-amber-600 py-2.5 font-mono text-xs font-bold text-white shadow-md transition-colors hover:from-rose-500 hover:to-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>ACTIVATING...</span>
            </>
          ) : (
            <>
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>ACTIVATE CORRIDOR (SIM)</span>
            </>
          )}
        </button>

        {successMsg && (
          <div
            role="status"
            className="rounded border border-emerald-800/60 bg-emerald-950/30 p-2 text-center font-mono text-[10px] text-emerald-300"
          >
            {successMsg}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded border border-rose-800/60 bg-rose-950/30 p-2 text-center font-mono text-[10px] text-rose-300"
          >
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}

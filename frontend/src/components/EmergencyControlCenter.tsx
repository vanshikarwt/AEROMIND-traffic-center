"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Clock,
  Info,
  Loader2,
  Route,
  ShieldCheck,
  Siren,
} from "lucide-react";
import { ApiError, PreemptionStatus, api } from "@/lib/api";
import { Badge, Button, Card } from "@/components/ui/primitives";

interface EmergencyControlCenterProps {
  activePreemption: PreemptionStatus | null;
  greenCorridorPath: number[] | null;
  onOverrideTriggered: () => void;
  onRequireLogin?: () => void;
  token: string | null;
}

const INTERSECTIONS = [
  { id: 1, name: "INT-A (Broadway & 42nd)" },
  { id: 2, name: "INT-B (5th Ave & 34th)" },
  { id: 3, name: "INT-C (FDR Drive & E 34th)" },
  { id: 4, name: "INT-D (Madison Ave & 57th)" },
  { id: 5, name: "INT-E (Lexington & 86th)" },
  { id: 6, name: "INT-F (7th Ave & 23rd St)" },
];

const VEHICLE_TYPES = [
  "Ambulance (Simulated)",
  "Fire Truck (Simulated)",
  "Police Unit (Simulated)",
];

const formatNodeCode = (id: number) => `INT-${String.fromCharCode(64 + id)}`;

function getRemainingSeconds(expiresAt?: string | null): number | null {
  if (!expiresAt) return null;
  const expiryMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiryMs)) return null;
  return Math.max(0, Math.round((expiryMs - Date.now()) / 1000));
}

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
  const [remainingSecs, setRemainingSecs] = useState<number | null>(null);

  useEffect(() => {
    const updateRemaining = () =>
      setRemainingSecs(getRemainingSeconds(activePreemption?.expires_at));
    updateRemaining();
    if (!activePreemption?.expires_at) return;
    const interval = setInterval(updateRemaining, 1000);
    return () => clearInterval(interval);
  }, [activePreemption?.expires_at]);

  const handleSimulateCorridor = async () => {
    if (!token) {
      setErrorMsg("Sign in as a Traffic Operator or Admin to run a corridor simulation.");
      onRequireLogin?.();
      return;
    }
    if (startNode === endNode) {
      setErrorMsg("Start and destination intersections must be different.");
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
        throw new Error("No valid directed route exists between those intersections.");
      }
      setSuccessMsg(
        `Simulated corridor activated: ${data.path.map(formatNodeCode).join(" → ")} (${data.total_travel_time_seconds}s estimated).`
      );
      onOverrideTriggered();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setErrorMsg("Session expired or unauthorized. Please sign in again.");
          onRequireLogin?.();
        } else if (err.status === 403) {
          setErrorMsg("Forbidden: Requires Traffic Operator or Admin role.");
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg("Unable to activate simulated corridor.");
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
    <Card className="flex flex-col gap-5 p-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-aero-border pb-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-aero-primary">
            <Route className="h-5 w-5 text-aero-accent" aria-hidden="true" />
            Route planner
          </h2>
          <p className="mt-0.5 text-xs text-aero-muted">
            Compute shortest directed corridor and persist a simulated override.
          </p>
        </div>
        <Badge tone="info">Simulation</Badge>
      </div>

      {/* Active / Idle Status */}
      {activePreemption ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-amber-900">
              <Siren className="h-4 w-4 text-amber-700" aria-hidden="true" />
              Simulated corridor active
            </span>
            {remainingSecs !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-900 shadow-sm">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {remainingSecs > 0 ? `Expires in ${remainingSecs}s` : "Expiring..."}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-amber-200/70 pt-3 text-xs">
            <div>
              <span className="block text-[10px] font-medium uppercase text-aero-muted">
                Vehicle
              </span>
              <span className="font-semibold text-aero-primary">
                {activePreemption.vehicle_type}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-medium uppercase text-aero-muted">
                Origin node
              </span>
              <span className="truncate font-semibold text-aero-primary">{activeNodeName}</span>
            </div>
            <div>
              <span className="block text-[10px] font-medium uppercase text-aero-muted">
                Priority lane
              </span>
              <span className="font-semibold text-aero-accent">{activePreemption.lane}</span>
            </div>
            <div>
              <span className="block text-[10px] font-medium uppercase text-aero-muted">
                Triggered by
              </span>
              <span className="truncate font-semibold text-aero-primary">
                {activePreemption.triggered_by || "Operator"}
              </span>
            </div>
          </div>

          {greenCorridorPath && greenCorridorPath.length > 0 && (
            <div className="rounded-xl bg-white p-3 shadow-sm">
              <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-aero-muted">
                Simulated route sequence
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {greenCorridorPath.map((id, idx) => (
                  <React.Fragment key={`${id}-${idx}`}>
                    <span className="rounded-lg bg-aero-accent/10 px-2 py-0.5 font-mono text-xs font-semibold text-aero-accent">
                      {formatNodeCode(id)}
                    </span>
                    {idx < greenCorridorPath.length - 1 && (
                      <ArrowRight className="h-3.5 w-3.5 text-aero-secondary" aria-hidden="true" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-aero-border bg-aero-bg/70 px-4 py-6 text-center">
          <ShieldCheck className="h-7 w-7 text-aero-accent" aria-hidden="true" />
          <span className="text-sm font-semibold text-aero-primary">No active simulation</span>
          <span className="max-w-xs text-xs text-aero-muted">
            Select a start and destination intersection below to simulate an emergency corridor.
          </span>
        </div>
      )}

      {/* Form controls */}
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="sim-vehicle-type"
            className="text-xs font-medium text-aero-text"
          >
            Emergency vehicle type
          </label>
          <select
            id="sim-vehicle-type"
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value)}
            className="rounded-control border border-aero-border bg-aero-surface px-3.5 py-2.5 text-sm text-aero-text focus:border-aero-accent focus:outline-none"
          >
            {VEHICLE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="sim-start-node"
              className="text-xs font-medium text-aero-text"
            >
              Start intersection
            </label>
            <select
              id="sim-start-node"
              value={startNode}
              onChange={(e) => setStartNode(Number(e.target.value))}
              className="rounded-control border border-aero-border bg-aero-surface px-3 py-2.5 text-sm text-aero-text focus:border-aero-accent focus:outline-none"
            >
              {INTERSECTIONS.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="sim-end-node"
              className="text-xs font-medium text-aero-text"
            >
              Destination intersection
            </label>
            <select
              id="sim-end-node"
              value={endNode}
              onChange={(e) => setEndNode(Number(e.target.value))}
              className="rounded-control border border-aero-border bg-aero-surface px-3 py-2.5 text-sm text-aero-text focus:border-aero-accent focus:outline-none"
            >
              {INTERSECTIONS.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Button
          variant="primary"
          size="lg"
          onClick={handleSimulateCorridor}
          disabled={loading}
          className="w-full"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Running simulation...
            </>
          ) : (
            <>
              <Route className="h-4 w-4" aria-hidden="true" />
              Simulate corridor
            </>
          )}
        </Button>

        {successMsg && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
          >
            {successMsg}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
          >
            {errorMsg}
          </div>
        )}
      </div>

      <div className="flex items-start gap-2 rounded-xl bg-aero-bg px-3.5 py-2.5 text-xs text-aero-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-aero-accent" aria-hidden="true" />
        <span>
          Requires Traffic Operator or Admin role. Corridor preemption is strictly a database
          simulation and does not control real traffic infrastructure.
        </span>
      </div>
    </Card>
  );
}

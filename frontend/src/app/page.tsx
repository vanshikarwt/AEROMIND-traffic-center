"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  AlertTriangle,
  BarChart2,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Layers,
  Lock,
  LogOut,
  MapPin,
  Radio,
  RefreshCw,
  Server,
  Upload,
  XCircle,
} from "lucide-react";
import EmergencyControlCenter from "@/components/EmergencyControlCenter";
import LoginModal from "@/components/LoginModal";
import SignalControlCenter from "@/components/SignalControlCenter";
import VideoUploadModal from "@/components/VideoUploadModal";
import {
  CurrentUser,
  DataSource,
  GridNodeTelemetry,
  HealthCheckResponse,
  PreemptionStatus,
  TokenResponse,
  TrafficLog,
  api,
  getDataSourceLabel,
} from "@/lib/api";
import { API_BASE_URL } from "@/lib/config";

const AIPredictionDashboard = dynamic(
  () => import("@/components/AIPredictionDashboard"),
  { ssr: false }
);

const RADAR_NODES = [
  { id: 1, label: "INT-A", top: "30%", left: "25%", x: 25, y: 30 },
  { id: 2, label: "INT-B", top: "65%", left: "40%", x: 40, y: 65 },
  { id: 3, label: "INT-C", top: "45%", left: "70%", x: 70, y: 45 },
  { id: 4, label: "INT-D", top: "18%", left: "60%", x: 60, y: 18 },
  { id: 5, label: "INT-E", top: "75%", left: "75%", x: 75, y: 75 },
  { id: 6, label: "INT-F", top: "50%", left: "15%", x: 15, y: 50 },
];

const NETWORK_LINKS = [
  { sourceId: 1, targetId: 2 },
  { sourceId: 1, targetId: 4 },
  { sourceId: 2, targetId: 3 },
  { sourceId: 3, targetId: 5 },
  { sourceId: 4, targetId: 5 },
  { sourceId: 4, targetId: 6 },
  { sourceId: 5, targetId: 6 },
  { sourceId: 6, targetId: 1 },
];

function getCongestionDotClass(node?: GridNodeTelemetry): string {
  if (!node || !node.has_recent_telemetry) {
    return "bg-slate-500 shadow-[0_0_8px_rgba(100,116,139,0.5)]";
  }
  switch (node.congestion_level) {
    case "Low":
      return "bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.8)]";
    case "Medium":
      return "bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.8)]";
    case "Heavy":
      return "bg-orange-500 shadow-[0_0_12px_rgba(249,115,22,0.8)]";
    case "Critical":
      return "bg-rose-500 shadow-[0_0_12px_rgba(239,68,68,0.8)] animate-pulse";
    default:
      return "bg-emerald-500";
  }
}

function getSourceBadgeClass(source: DataSource, isSimulated: boolean): string {
  if (source === "insufficient_data") {
    return "border-slate-700 bg-slate-900 text-slate-300";
  }
  if (source === "yolo" && !isSimulated) {
    return "border-emerald-500/30 bg-emerald-950/40 text-emerald-300";
  }
  return "border-amber-500/30 bg-amber-950/30 text-amber-300";
}

export default function CommandCenter() {
  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<string>("");
  const [currentTime, setCurrentTime] = useState<string>("");

  const [nodes, setNodes] = useState<GridNodeTelemetry[]>([]);
  const [telemetryLoading, setTelemetryLoading] = useState<boolean>(true);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [networkCongestionIndex, setNetworkCongestionIndex] = useState<number>(0);
  const [gridSimulated, setGridSimulated] = useState<boolean>(true);
  const [activePreemption, setActivePreemption] = useState<PreemptionStatus | null>(null);
  const [greenCorridorPath, setGreenCorridorPath] = useState<number[] | null>(null);

  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(false);
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState<boolean>(true);

  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);

  const clearSession = useCallback(() => {
    setToken(null);
    setCurrentUser(null);
    sessionStorage.removeItem("aeromind_auth_token");
  }, []);

  // Validate saved session against backend on mount (never trust unverified local storage)
  useEffect(() => {
    const savedToken = sessionStorage.getItem("aeromind_auth_token");
    if (!savedToken) return;

    let cancelled = false;
    api
      .me(savedToken)
      .then((user) => {
        if (!cancelled) {
          setToken(savedToken);
          setCurrentUser(user);
        }
      })
      .catch(() => {
        if (!cancelled) clearSession();
      });

    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const handleLoginSuccess = (session: TokenResponse) => {
    setToken(session.access_token);
    setCurrentUser({ username: session.username, role: session.role });
    sessionStorage.setItem("aeromind_auth_token", session.access_token);
  };

  const checkHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const data = await api.health();
      setHealth(data);
      setHealthError(null);
    } catch (err: any) {
      setHealth(null);
      setHealthError(err?.message || "Backend gateway unreachable");
    } finally {
      setHealthLoading(false);
      setLastChecked(new Date().toLocaleTimeString());
    }
  }, []);

  const fetchTelemetry = useCallback(async () => {
    try {
      const data = await api.gridTelemetry();
      setNodes(data.nodes);
      setNetworkCongestionIndex(data.network_congestion_index);
      setActivePreemption(data.active_preemption);
      setGreenCorridorPath(data.green_corridor_path);
      setGridSimulated(data.is_simulated);
      setTelemetryError(null);
    } catch (err: any) {
      setTelemetryError(err?.message || "Unable to fetch grid telemetry");
    } finally {
      setTelemetryLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
    fetchTelemetry();
    setCurrentTime(new Date().toLocaleString());

    const clockInterval = setInterval(() => {
      setCurrentTime(new Date().toLocaleString());
    }, 1000);
    const healthInterval = setInterval(checkHealth, 15000);
    const telemetryInterval = setInterval(fetchTelemetry, 5000);

    return () => {
      clearInterval(clockInterval);
      clearInterval(healthInterval);
      clearInterval(telemetryInterval);
    };
  }, [checkHealth, fetchTelemetry]);

  const handleUploadSuccess = (_intersectionId: number, _logData: TrafficLog) => {
    fetchTelemetry();
  };

  const reportingNodes = nodes.filter((n) => n.has_recent_telemetry).length;
  const activeCount = nodes.filter((n) => n.status === "active").length;
  const congestedCount = nodes.filter((n) => n.status === "congested").length;
  const maintenanceCount = nodes.filter((n) => n.status === "maintenance").length;

  return (
    <div className="relative flex min-h-screen flex-col bg-[#070b13] text-slate-100 selection:bg-emerald-500/30 selection:text-emerald-200">
      <div className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-950/20 via-slate-950/80 to-[#070b13]" />

      {/* Header */}
      <header className="relative z-10 flex flex-col items-start justify-between gap-4 border-b border-slate-800 bg-[#090f1d]/90 px-4 py-4 backdrop-blur-md sm:px-6 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3">
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-2.5">
            <Radio className="h-6 w-6 text-emerald-400" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-lg font-bold uppercase tracking-tight text-white sm:text-xl">
                AeroMind Traffic Center
              </h1>
              <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                v1.1.0
              </span>
              {gridSimulated && (
                <span className="rounded border border-amber-500/30 bg-amber-950/40 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
                  Simulation Mode
                </span>
              )}
            </div>
            <p className="font-mono text-[11px] text-slate-400">
              AI Traffic Analytics & Adaptive Signal Simulation Dashboard
            </p>
          </div>
        </div>

        <nav
          aria-label="Primary actions"
          className="flex flex-wrap items-center gap-2.5 font-mono text-xs text-slate-300 sm:gap-3"
        >
          {currentUser ? (
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0d1527] px-3 py-1.5">
              <span className="text-[10px] text-slate-300">{currentUser.username}</span>
              <span
                className={`rounded border px-2 py-0.5 text-[9px] font-bold uppercase ${
                  currentUser.role === "Admin"
                    ? "border-rose-500/30 bg-rose-950/40 text-rose-300"
                    : currentUser.role === "Traffic Operator"
                    ? "border-amber-500/30 bg-amber-950/40 text-amber-300"
                    : "border-slate-700 bg-slate-900 text-slate-300"
                }`}
              >
                {currentUser.role}
              </span>
              <button
                type="button"
                onClick={clearSession}
                aria-label="Sign out"
                className="flex items-center gap-1 text-[10px] font-semibold text-rose-300 hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsLoginModalOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d1527] px-3.5 py-2 font-bold text-slate-100 transition-colors hover:border-emerald-500/40 hover:bg-slate-800"
            >
              <Lock className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Sign In
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsUploadModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-600 px-3.5 py-2 font-bold text-white transition-colors hover:bg-emerald-500"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Analyze Video
          </button>

          <button
            type="button"
            onClick={() => setIsAnalyticsOpen((prev) => !prev)}
            className={`rounded-lg border px-3.5 py-2 font-bold transition-colors ${
              isAnalyticsOpen
                ? "border-emerald-500/30 bg-slate-800 text-emerald-300"
                : "border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
            }`}
          >
            Forecast
          </button>

          <div className="flex items-center gap-2 border-l border-slate-800 pl-3">
            {healthLoading ? (
              <span className="flex items-center gap-1.5 text-[10px] text-amber-300">
                <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                PINGING
              </span>
            ) : health?.status === "healthy" ? (
              <span className="flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                ONLINE
              </span>
            ) : (
              <span className="flex items-center gap-1.5 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                OFFLINE
              </span>
            )}
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main className="relative z-10 grid flex-1 grid-cols-1 gap-6 p-4 sm:p-6 xl:grid-cols-12">
        {/* Left column */}
        <section className="flex flex-col gap-6 xl:col-span-4">
          {/* Connection status */}
          <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-[#0b1220]/80 p-5 shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
              <h2 className="flex items-center gap-2 font-mono text-sm font-semibold uppercase tracking-wider text-slate-200">
                <Server className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Gateway Health
              </h2>
              <button
                type="button"
                onClick={checkHealth}
                disabled={healthLoading}
                className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono text-[10px] text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${healthLoading ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Sync
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono text-[11px]">
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <span className="block text-[9px] text-slate-400">API BASE</span>
                <span className="mt-0.5 block truncate font-semibold text-slate-200">
                  {API_BASE_URL}
                </span>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <span className="block text-[9px] text-slate-400">TIME</span>
                <span className="mt-0.5 block truncate font-semibold text-slate-200">
                  {currentTime || "—"}
                </span>
              </div>
            </div>

            {health ? (
              <div className="flex flex-col gap-2 rounded-lg border border-emerald-800/40 bg-emerald-950/20 p-4 font-mono text-xs">
                <div className="flex items-center gap-2 font-bold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                  <span>API Connected ({health.environment})</span>
                </div>
                <div className="flex justify-between border-t border-emerald-900/40 pt-2 text-[11px] text-slate-300">
                  <span className="text-slate-400">Database:</span>
                  <span className="flex items-center gap-1 text-emerald-300">
                    <Database className="h-3 w-3" aria-hidden="true" />
                    {health.database}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-slate-300">
                  <span className="text-slate-400">YOLO AI Detection:</span>
                  <span>{health.ai_detection_enabled ? "Enabled" : "Disabled"}</span>
                </div>
              </div>
            ) : healthError ? (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-lg border border-rose-900/40 bg-rose-950/20 p-4 font-mono text-xs"
              >
                <div className="flex items-center gap-2 font-bold text-rose-300">
                  <XCircle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                  <span>Gateway Unreachable</span>
                </div>
                <p className="text-[11px] text-slate-300">{healthError}</p>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2 py-4 font-mono text-xs text-slate-400">
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                Checking backend status...
              </div>
            )}

            <div className="flex justify-between font-mono text-[10px] text-slate-400">
              <span>Poll: 15s</span>
              <span>Last check: {lastChecked || "Never"}</span>
            </div>
          </div>

          {/* Live Summary Telemetry (derived from real API response, zero hardcoded KPIs) */}
          <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-[#0b1220]/80 p-5 shadow-xl backdrop-blur-md">
            <h2 className="flex items-center gap-2 border-b border-slate-800 pb-3 font-mono text-sm font-semibold uppercase tracking-wider text-slate-200">
              <Cpu className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Network Snapshot
            </h2>

            <div className="grid grid-cols-2 gap-3 font-mono">
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3.5">
                <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
                  <span>Congestion Index</span>
                  <AlertTriangle
                    className={`h-3.5 w-3.5 ${
                      networkCongestionIndex >= 70
                        ? "text-rose-400"
                        : networkCongestionIndex >= 40
                        ? "text-amber-400"
                        : "text-emerald-400"
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-1.5 text-2xl font-bold text-white">
                  {reportingNodes > 0 ? `${Math.round(networkCongestionIndex)}%` : "—"}
                </div>
                <span className="text-[10px] text-slate-400">
                  {reportingNodes > 0
                    ? `${reportingNodes} node(s) reporting`
                    : "No telemetry logs yet"}
                </span>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3.5">
                <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
                  <span>Registered Nodes</span>
                  <MapPin className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                </div>
                <div className="mt-1.5 text-2xl font-bold text-white">{nodes.length}</div>
                <span className="text-[10px] text-slate-400">
                  {activeCount} active · {congestedCount} congested
                </span>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3.5">
                <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
                  <span>Total Vehicles</span>
                  <BarChart2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                </div>
                <div className="mt-1.5 text-2xl font-bold text-white">
                  {reportingNodes > 0
                    ? nodes.reduce((sum, n) => sum + n.vehicle_count, 0)
                    : "—"}
                </div>
                <span className="text-[10px] text-slate-400">Latest snapshot sum</span>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3.5">
                <div className="flex items-center justify-between text-[10px] uppercase text-slate-400">
                  <span>AI Engine</span>
                  <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                </div>
                <div className="mt-1.5 text-lg font-bold text-white">
                  {health?.ai_detection_enabled ? "YOLOv8" : "Simulated"}
                </div>
                <span className="text-[10px] text-slate-400">
                  {health?.simulation_mode ? "Fallback active" : "Strict mode"}
                </span>
              </div>
            </div>
          </div>

          <EmergencyControlCenter
            activePreemption={activePreemption}
            greenCorridorPath={greenCorridorPath}
            onOverrideTriggered={fetchTelemetry}
            onRequireLogin={() => setIsLoginModalOpen(true)}
            token={token}
          />
        </section>

        {/* Middle column */}
        <section className="flex flex-col gap-6 xl:col-span-4">
          <div className="relative flex h-[380px] flex-col gap-4 rounded-xl border border-slate-800 bg-[#0b1220]/80 p-5 shadow-xl backdrop-blur-md">
            <h2 className="flex items-center gap-2 border-b border-slate-800 pb-3 font-mono text-sm font-semibold uppercase tracking-wider text-slate-200">
              <Layers className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Network Topology Radar
            </h2>

            <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950/80 p-6 shadow-inner">
              <div className="absolute aspect-square w-[90%] max-w-[280px] rounded-full border border-emerald-500/15" />
              <div className="absolute aspect-square w-[60%] max-w-[280px] rounded-full border border-emerald-500/15" />
              <div className="absolute aspect-square w-[30%] max-w-[280px] rounded-full border border-emerald-500/15" />
              <div className="absolute h-[1px] w-[90%] max-w-[280px] bg-emerald-500/15" />
              <div className="absolute h-[90%] max-h-[280px] w-[1px] bg-emerald-500/15" />
              <div className="animate-radar-sweep pointer-events-none absolute left-[5%] top-[5%] h-[45%] w-[45%] origin-bottom-right rounded-tl-full bg-gradient-to-tl from-emerald-500/15 to-transparent" />

              <svg
                className="pointer-events-none absolute inset-0 z-10 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <defs>
                  <marker
                    id="arrow-orange"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#f97316" />
                  </marker>
                  <marker
                    id="arrow-emerald"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#10b981" />
                  </marker>
                </defs>

                {greenCorridorPath && greenCorridorPath.length > 1 && (
                  <g>
                    {greenCorridorPath.map((nodeId, idx) => {
                      if (idx === 0) return null;
                      const sourcePos = RADAR_NODES.find(
                        (n) => n.id === greenCorridorPath[idx - 1]
                      );
                      const targetPos = RADAR_NODES.find((n) => n.id === nodeId);
                      if (!sourcePos || !targetPos) return null;
                      return (
                        <g key={`corridor-${idx}`}>
                          <line
                            x1={sourcePos.x}
                            y1={sourcePos.y}
                            x2={targetPos.x}
                            y2={targetPos.y}
                            stroke="#10b981"
                            strokeWidth="3.5"
                            strokeOpacity="0.8"
                          />
                          <line
                            x1={sourcePos.x}
                            y1={sourcePos.y}
                            x2={targetPos.x}
                            y2={targetPos.y}
                            stroke="#6ee7b7"
                            strokeWidth="2"
                            strokeDasharray="10 30"
                            className="animate-dash"
                            markerEnd="url(#arrow-emerald)"
                          />
                        </g>
                      );
                    })}
                  </g>
                )}

                {NETWORK_LINKS.map((link, idx) => {
                  const targetNode = nodes.find((n) => n.intersection_id === link.targetId);
                  if (!targetNode || targetNode.predicted_incoming_vehicles <= 20) return null;
                  const sourcePos = RADAR_NODES.find((n) => n.id === link.sourceId);
                  const targetPos = RADAR_NODES.find((n) => n.id === link.targetId);
                  if (!sourcePos || !targetPos) return null;
                  return (
                    <line
                      key={idx}
                      x1={sourcePos.x}
                      y1={sourcePos.y}
                      x2={targetPos.x}
                      y2={targetPos.y}
                      stroke="#f97316"
                      strokeWidth="1.5"
                      strokeDasharray="6 10"
                      className="animate-dash"
                      markerEnd="url(#arrow-orange)"
                    />
                  );
                })}
              </svg>

              {RADAR_NODES.map((nodeInfo) => {
                const state = nodes.find((n) => n.intersection_id === nodeInfo.id);
                return (
                  <div
                    key={nodeInfo.id}
                    className="absolute z-20 flex -translate-x-1/2 -translate-y-[5px] flex-col items-center"
                    style={{ top: nodeInfo.top, left: nodeInfo.left }}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${getCongestionDotClass(state)}`} />
                    <span className="mt-1 rounded border border-slate-700 bg-slate-900/95 px-1.5 py-0.5 font-mono text-[9px] text-slate-200 shadow">
                      {nodeInfo.label}
                    </span>
                  </div>
                );
              })}

              <div className="absolute bottom-3 left-3 z-20 flex flex-col gap-1 rounded-lg border border-slate-800 bg-slate-900/90 p-2 font-mono text-[9px] text-slate-300">
                <span>Active: {activeCount}</span>
                <span>Congested: {congestedCount}</span>
                <span>Maintenance: {maintenanceCount}</span>
              </div>
            </div>
          </div>

          <SignalControlCenter />
        </section>

        {/* Right column: Intersection matrix */}
        <section className="flex flex-col gap-6 xl:col-span-4">
          <div className="flex flex-1 flex-col gap-4 rounded-xl border border-slate-800 bg-[#0b1220]/80 p-5 shadow-xl backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="flex items-center gap-2 font-mono text-sm font-semibold uppercase tracking-wider text-slate-200">
                <BarChart2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Intersection Matrix
              </h2>
              <button
                type="button"
                onClick={fetchTelemetry}
                className="font-mono text-[10px] text-emerald-400 hover:text-emerald-300"
              >
                Refresh
              </button>
            </div>

            {telemetryError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-900/50 bg-rose-950/30 p-3 font-mono text-xs text-rose-300"
              >
                {telemetryError}
              </div>
            )}

            {telemetryLoading ? (
              <div className="flex flex-1 items-center justify-center gap-2 py-12 font-mono text-xs text-slate-400">
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading intersections...
              </div>
            ) : nodes.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 py-12 text-center font-mono text-xs text-slate-400">
                <span>No intersections registered yet.</span>
                <span className="mt-1 text-[10px] text-slate-500">
                  Start the backend service to seed default intersections.
                </span>
              </div>
            ) : (
              <div className="flex max-h-[600px] flex-1 flex-col gap-3 overflow-y-auto pr-1">
                {nodes.map((node) => (
                  <article
                    key={node.intersection_id}
                    className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3.5 transition-colors hover:border-slate-700"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-mono text-xs font-bold text-white">
                        <MapPin
                          className={`h-3.5 w-3.5 flex-shrink-0 ${
                            node.status === "congested"
                              ? "text-rose-400"
                              : node.status === "maintenance"
                              ? "text-amber-400"
                              : "text-emerald-400"
                          }`}
                          aria-hidden="true"
                        />
                        {node.name}
                      </span>

                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${getSourceBadgeClass(
                          node.data_source,
                          node.is_simulated
                        )}`}
                      >
                        {getDataSourceLabel(node.data_source, node.is_simulated)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-2 font-mono text-[10px]">
                      <div>
                        <span className="block text-[9px] uppercase text-slate-400">Vehicles</span>
                        <span className="font-semibold text-slate-100">
                          {node.has_recent_telemetry ? node.vehicle_count : "—"}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[9px] uppercase text-slate-400">Density</span>
                        <span className="font-semibold text-slate-100">
                          {node.has_recent_telemetry ? `${node.density_percentage}%` : "—"}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[9px] uppercase text-slate-400">Level</span>
                        <span
                          className={`font-bold ${
                            !node.has_recent_telemetry
                              ? "text-slate-400"
                              : node.congestion_level === "Critical"
                              ? "text-rose-400"
                              : node.congestion_level === "Heavy"
                              ? "text-orange-400"
                              : node.congestion_level === "Medium"
                              ? "text-amber-300"
                              : "text-emerald-400"
                          }`}
                        >
                          {node.has_recent_telemetry ? node.congestion_level : "No Data"}
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {isAnalyticsOpen && (
          <section className="w-full xl:col-span-12">
            <AIPredictionDashboard />
          </section>
        )}
      </main>

      <footer className="relative z-10 flex flex-col items-center justify-between gap-2 border-t border-slate-800 bg-[#060b14] px-6 py-3 font-mono text-[10px] text-slate-400 sm:flex-row">
        <div className="flex items-center gap-2">
          <Activity className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>AeroMind Traffic Center {"//"} Simulation & Analytics Platform</span>
        </div>
        <span>Not connected to physical traffic signal infrastructure</span>
      </footer>

      {isLoginModalOpen && (
        <LoginModal
          onClose={() => setIsLoginModalOpen(false)}
          onSuccess={handleLoginSuccess}
        />
      )}

      {isUploadModalOpen && (
        <VideoUploadModal
          onClose={() => setIsUploadModalOpen(false)}
          onSuccess={handleUploadSuccess}
          onRequireLogin={() => {
            setIsUploadModalOpen(false);
            setIsLoginModalOpen(true);
          }}
          token={token}
        />
      )}
    </div>
  );
}

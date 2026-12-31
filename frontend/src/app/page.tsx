"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity,
  ArrowDownRight,
  BarChart3,
  Car,
  Gauge,
  MapPin,
  RefreshCw,
} from "lucide-react";
import EmergencyControlCenter from "@/components/EmergencyControlCenter";
import IntersectionCard from "@/components/IntersectionCard";
import IntersectionDetailView from "@/components/IntersectionDetailView";
import LoginModal from "@/components/LoginModal";
import Navbar, { NavSection } from "@/components/Navbar";
import NetworkTopologyMap from "@/components/NetworkTopologyMap";
import SignalControlCenter from "@/components/SignalControlCenter";
import VideoUploadModal from "@/components/VideoUploadModal";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from "@/components/ui/primitives";
import {
  CurrentUser,
  GridNodeTelemetry,
  HealthCheckResponse,
  IntersectionSummary,
  PreemptionStatus,
  TokenResponse,
  TrafficLog,
  api,
} from "@/lib/api";

const AIPredictionDashboard = dynamic(
  () => import("@/components/AIPredictionDashboard"),
  { ssr: false }
);

export default function HomePage() {
  const [activeSection, setActiveSection] = useState<NavSection>("overview");
  const [selectedIntersectionId, setSelectedIntersectionId] = useState<number | null>(1);
  const [detailIntersectionId, setDetailIntersectionId] = useState<number | null>(null);
  const overviewRef = useRef<HTMLElement>(null);

  // Health
  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [healthOnline, setHealthOnline] = useState<boolean | null>(null);

  // Telemetry & Intersections
  const [intersections, setIntersections] = useState<IntersectionSummary[]>([]);
  const [nodes, setNodes] = useState<GridNodeTelemetry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [networkCongestionIndex, setNetworkCongestionIndex] = useState<number>(0);
  const [gridSimulated, setGridSimulated] = useState<boolean>(true);
  const [activePreemption, setActivePreemption] = useState<PreemptionStatus | null>(null);
  const [greenCorridorPath, setGreenCorridorPath] = useState<number[] | null>(null);

  // Modals & Auth
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);

  const clearSession = useCallback(() => {
    setToken(null);
    setCurrentUser(null);
    sessionStorage.removeItem("aeromind_auth_token");
  }, []);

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

  const fetchHealth = useCallback(async () => {
    try {
      const data = await api.health();
      setHealth(data);
      setHealthOnline(data.status === "healthy");
    } catch {
      setHealth(null);
      setHealthOnline(false);
    }
  }, []);

  const fetchDashboardData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const [telemetry, list] = await Promise.all([
        api.gridTelemetry(),
        api.listIntersections().catch(() => [] as IntersectionSummary[]),
      ]);
      setNodes(telemetry.nodes);
      setNetworkCongestionIndex(telemetry.network_congestion_index);
      setActivePreemption(telemetry.active_preemption);
      setGreenCorridorPath(telemetry.green_corridor_path);
      setGridSimulated(telemetry.is_simulated);
      if (list.length > 0) setIntersections(list);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Unable to load live network telemetry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth();
    fetchDashboardData(true);
    const healthTimer = setInterval(fetchHealth, 15000);
    const dataTimer = setInterval(() => fetchDashboardData(false), 8000);
    return () => {
      clearInterval(healthTimer);
      clearInterval(dataTimer);
    };
  }, [fetchHealth, fetchDashboardData]);

  const handleExploreDashboard = () => {
    setActiveSection("overview");
    setTimeout(() => {
      overviewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 40);
  };

  const handleViewDetails = (intersectionId: number) => {
    setSelectedIntersectionId(intersectionId);
    setDetailIntersectionId(intersectionId);
    setActiveSection("intersections");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleUploadSuccess = (_id: number, _log: TrafficLog) => {
    fetchDashboardData(false);
  };

  const reportingNodes = nodes.filter((n) => n.has_recent_telemetry);
  const totalVehicles = reportingNodes.reduce((sum, n) => sum + n.vehicle_count, 0);
  const activeCount = nodes.filter((n) => n.status === "active").length;
  const congestedCount = nodes.filter((n) => n.status === "congested").length;

  const getDetails = (id: number) => intersections.find((item) => item.id === id);

  return (
    <div className="flex min-h-screen flex-col bg-aero-bg text-aero-text">
      <Navbar
        activeSection={activeSection}
        onSelectSection={(section) => {
          setActiveSection(section);
          setDetailIntersectionId(null);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        currentUser={currentUser}
        onOpenLogin={() => setIsLoginOpen(true)}
        onLogout={clearSession}
        onOpenUpload={() => setIsUploadOpen(true)}
        isOnline={healthOnline}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-12 px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        {/* OVERVIEW SECTION */}
        {activeSection === "overview" && (
          <>
            {/* Section A — Editorial Hero */}
            <section
              aria-label="AeroMind Traffic Intelligence Center"
              className="relative overflow-hidden rounded-panel bg-gradient-to-br from-[#183447] via-[#244B61] to-[#397C83] shadow-hero"
            >
              {/* Local aerial city image with soft gradient fallback */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/hero-city.jpg"
                alt="Aerial view of modern smart-city boulevards and tree-lined intersections"
                className="h-[360px] w-full object-cover object-center sm:h-[420px] lg:h-[460px]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-[#122837]/88 via-[#183447]/65 to-[#183447]/20"
              />

              <div className="absolute inset-0 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16">
                <div className="max-w-2xl animate-fade-in">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-white backdrop-blur-sm">
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-300" />
                    Smart-City Simulation Platform
                  </span>

                  <h1 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-5xl lg:text-[52px] lg:leading-[1.08]">
                    <span className="block text-sm font-semibold uppercase tracking-[0.22em] text-teal-200 sm:text-base">
                      AEROMIND
                    </span>
                    Traffic Intelligence Center
                  </h1>

                  <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-100/90 sm:text-lg">
                    Explore traffic patterns, intersection activity and predictive analytics in a
                    smart-city simulation.
                  </p>

                  <div className="mt-8 flex flex-wrap items-center gap-3">
                    <Button
                      variant="accent"
                      size="lg"
                      onClick={handleExploreDashboard}
                      className="rounded-full bg-white text-aero-primary hover:bg-aero-soft"
                    >
                      Explore dashboard
                      <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="secondary"
                      size="lg"
                      onClick={() => setActiveSection("forecasts")}
                      className="rounded-full border-white/30 bg-white/10 text-white backdrop-blur-sm hover:border-white/50 hover:bg-white/20"
                    >
                      <BarChart3 className="h-4 w-4" aria-hidden="true" />
                      View forecasts
                    </Button>
                  </div>
                </div>
              </div>
            </section>

            {/* Section B — Network Overview (Live API Metrics) */}
            <section
              ref={overviewRef}
              id="network-overview"
              aria-labelledby="overview-metrics-heading"
              className="flex flex-col gap-5"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2
                    id="overview-metrics-heading"
                    className="text-2xl font-semibold tracking-tight text-aero-primary"
                  >
                    Network overview
                  </h2>
                  <p className="mt-1 text-sm text-aero-muted">
                    Live metrics sourced directly from the FastAPI backend.
                  </p>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => fetchDashboardData(true)}
                  disabled={loading}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  Refresh data
                </Button>
              </div>

              {error ? (
                <ErrorState
                  title="Network telemetry unavailable"
                  message={error}
                  onRetry={() => fetchDashboardData(true)}
                />
              ) : loading ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[0, 1, 2, 3].map((idx) => (
                    <Card key={idx} className="p-5">
                      <Skeleton className="h-4 w-28" />
                      <Skeleton className="mt-3 h-8 w-20" />
                      <Skeleton className="mt-2 h-3 w-36" />
                    </Card>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Card className="flex flex-col gap-2 p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-aero-muted">
                      <span>Total intersections</span>
                      <MapPin className="h-4 w-4 text-aero-accent" aria-hidden="true" />
                    </div>
                    <div className="text-3xl font-bold tabular-nums text-aero-primary">
                      {nodes.length}
                    </div>
                    <p className="text-xs text-aero-muted">
                      {activeCount} active · {congestedCount} congested
                    </p>
                  </Card>

                  <Card className="flex flex-col gap-2 p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-aero-muted">
                      <span>Current vehicle count</span>
                      <Car className="h-4 w-4 text-aero-accent" aria-hidden="true" />
                    </div>
                    <div className="text-3xl font-bold tabular-nums text-aero-primary">
                      {reportingNodes.length > 0 ? totalVehicles : "—"}
                    </div>
                    <p className="text-xs text-aero-muted">
                      {reportingNodes.length > 0
                        ? `Across ${reportingNodes.length} reporting node(s)`
                        : "No telemetry logs recorded yet"}
                    </p>
                  </Card>

                  <Card className="flex flex-col gap-2 p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-aero-muted">
                      <span>Average congestion</span>
                      <Gauge className="h-4 w-4 text-aero-accent" aria-hidden="true" />
                    </div>
                    <div className="text-3xl font-bold tabular-nums text-aero-primary">
                      {reportingNodes.length > 0
                        ? `${Math.round(networkCongestionIndex)}%`
                        : "—"}
                    </div>
                    <p className="text-xs text-aero-muted">
                      {reportingNodes.length > 0
                        ? networkCongestionIndex >= 70
                          ? "Heavy network load"
                          : networkCongestionIndex >= 40
                          ? "Moderate network load"
                          : "Calm traffic conditions"
                        : "Upload video data to populate"}
                    </p>
                  </Card>

                  <Card className="flex flex-col gap-2 p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-aero-muted">
                      <span>Simulation status</span>
                      <Activity className="h-4 w-4 text-aero-accent" aria-hidden="true" />
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <Badge tone={gridSimulated || health?.simulation_mode ? "info" : "accent"}>
                        {gridSimulated || health?.simulation_mode ? "Simulation Active" : "Live AI"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-aero-muted">
                      {health?.ai_detection_enabled
                        ? "YOLOv8 detection enabled"
                        : "AI optional — simulation fallback"}
                    </p>
                  </Card>
                </div>
              )}
            </section>

            {/* Section C — Intersection Cards */}
            <section aria-labelledby="intersection-cards-heading" className="flex flex-col gap-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2
                    id="intersection-cards-heading"
                    className="text-2xl font-semibold tracking-tight text-aero-primary"
                  >
                    Monitored intersections
                  </h2>
                  <p className="mt-1 text-sm text-aero-muted">
                    Select any location to inspect live status, telemetry provenance, and history.
                  </p>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveSection("intersections")}
                >
                  View all intersections
                </Button>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {[0, 1, 2].map((idx) => (
                    <Card key={idx} className="overflow-hidden">
                      <Skeleton className="h-36 w-full rounded-none" />
                      <div className="space-y-3 p-5">
                        <Skeleton className="h-5 w-3/4" />
                        <Skeleton className="h-14 w-full" />
                        <Skeleton className="h-10 w-full" />
                      </div>
                    </Card>
                  ))}
                </div>
              ) : nodes.length === 0 ? (
                <EmptyState
                  icon={<MapPin className="h-5 w-5" aria-hidden="true" />}
                  title="No intersections available"
                  description="Connect the FastAPI backend so registered smart-city intersections appear here."
                />
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {nodes.map((node) => (
                    <IntersectionCard
                      key={node.intersection_id}
                      node={node}
                      details={getDetails(node.intersection_id)}
                      isSelected={selectedIntersectionId === node.intersection_id}
                      onViewDetails={handleViewDetails}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Section D — Interactive Network Visualization */}
            <section aria-labelledby="network-map-heading" className="flex flex-col gap-5">
              <div>
                <h2
                  id="network-map-heading"
                  className="text-2xl font-semibold tracking-tight text-aero-primary"
                >
                  City network visualization
                </h2>
                <p className="mt-1 text-sm text-aero-muted">
                  Simulated directed edges between intersections and any active emergency corridor.
                </p>
              </div>

              <NetworkTopologyMap
                nodes={nodes}
                selectedId={selectedIntersectionId}
                onSelectNode={(id) => setSelectedIntersectionId(id)}
                greenCorridorPath={greenCorridorPath}
              />
            </section>
          </>
        )}

        {/* INTERSECTIONS SECTION (Grid + Detail View) */}
        {activeSection === "intersections" && (
          <section className="flex flex-col gap-6">
            {detailIntersectionId !== null ? (
              <IntersectionDetailView
                intersectionId={detailIntersectionId}
                node={nodes.find((n) => n.intersection_id === detailIntersectionId)}
                details={getDetails(detailIntersectionId)}
                onBack={() => {
                  setDetailIntersectionId(null);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                onOpenSignals={() => {
                  setActiveSection("signals");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            ) : (
              <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h1 className="text-3xl font-bold tracking-tight text-aero-primary">
                      Intersections
                    </h1>
                    <p className="mt-1 text-sm text-aero-muted">
                      Browse every registered intersection and inspect its latest telemetry snapshot.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveSection("overview")}
                  >
                    Back to overview
                  </Button>
                </div>

                {error ? (
                  <ErrorState message={error} onRetry={() => fetchDashboardData(true)} />
                ) : nodes.length === 0 ? (
                  <EmptyState
                    icon={<MapPin className="h-5 w-5" aria-hidden="true" />}
                    title="No intersections found"
                    description="Start the backend API to load registered intersections."
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                    {nodes.map((node) => (
                      <IntersectionCard
                        key={node.intersection_id}
                        node={node}
                        details={getDetails(node.intersection_id)}
                        isSelected={selectedIntersectionId === node.intersection_id}
                        onViewDetails={handleViewDetails}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* SIGNALS SECTION (Redesigned in Phase 6) */}
        {activeSection === "signals" && (
          <section className="flex flex-col gap-6">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-aero-primary">
                Signal simulation
              </h1>
              <p className="mt-1 text-sm text-aero-muted">
                Advisory timing recommendations computed from backend telemetry (not live hardware).
              </p>
            </div>
            <div className="max-w-2xl">
              <SignalControlCenter />
            </div>
          </section>
        )}

        {/* FORECASTS SECTION (Redesigned in Phase 7) */}
        {activeSection === "forecasts" && (
          <section className="flex flex-col gap-6">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-aero-primary">
                Congestion forecasts
              </h1>
              <p className="mt-1 text-sm text-aero-muted">
                5-, 15-, and 30-minute trend projections with transparent data-source labeling.
              </p>
            </div>
            <AIPredictionDashboard />
          </section>
        )}

        {/* EMERGENCY SIMULATION SECTION (Redesigned in Phase 8) */}
        {activeSection === "emergency" && (
          <section className="flex flex-col gap-6">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-aero-primary">
                Emergency corridor simulation
              </h1>
              <p className="mt-1 text-sm text-aero-muted">
                Authorized route preemption simulation persisted in the database.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <EmergencyControlCenter
                  activePreemption={activePreemption}
                  greenCorridorPath={greenCorridorPath}
                  onOverrideTriggered={() => fetchDashboardData(false)}
                  onRequireLogin={() => setIsLoginOpen(true)}
                  token={token}
                />
              </div>
              <div className="lg:col-span-7">
                <NetworkTopologyMap
                  nodes={nodes}
                  selectedId={selectedIntersectionId}
                  onSelectNode={(id) => setSelectedIntersectionId(id)}
                  greenCorridorPath={greenCorridorPath}
                />
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="mt-auto border-t border-aero-border bg-aero-surface">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-aero-muted sm:flex-row sm:px-6 lg:px-8">
          <span className="font-medium text-aero-primary">
            AeroMind Traffic Intelligence Center
          </span>
          <span>
            Smart-city simulation & analytics platform — not connected to live traffic hardware.
          </span>
        </div>
      </footer>

      {isLoginOpen && (
        <LoginModal
          onClose={() => setIsLoginOpen(false)}
          onSuccess={handleLoginSuccess}
        />
      )}

      {isUploadOpen && (
        <VideoUploadModal
          onClose={() => setIsUploadOpen(false)}
          onSuccess={handleUploadSuccess}
          onRequireLogin={() => {
            setIsUploadOpen(false);
            setIsLoginOpen(true);
          }}
          token={token}
        />
      )}
    </div>
  );
}

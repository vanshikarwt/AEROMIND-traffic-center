"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Info, RefreshCw } from "lucide-react";
import { ForecastAnalyticsResponse, api, getDataSourceLabel } from "@/lib/api";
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

const INTERSECTION_OPTIONS = [
  { id: 1, name: "INT-A (Broadway & 42nd)" },
  { id: 2, name: "INT-B (5th Ave & 34th)" },
  { id: 3, name: "INT-C (FDR Drive & E 34th)" },
  { id: 4, name: "INT-D (Madison Ave & 57th)" },
  { id: 5, name: "INT-E (Lexington & 86th)" },
  { id: 6, name: "INT-F (7th Ave & 23rd St)" },
];

function getRiskMeta(density: number): { label: string; tone: BadgeTone } {
  if (density < 40) return { label: "Low risk", tone: "success" };
  if (density < 75) return { label: "Moderate / high", tone: "warning" };
  return { label: "Critical risk", tone: "danger" };
}

export default function AIPredictionDashboard() {
  const [selectedId, setSelectedId] = useState<number>(1);
  const [data, setData] = useState<ForecastAnalyticsResponse | null>(null);
  const [metric, setMetric] = useState<"density" | "vehicle_count">("density");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchForecast = useCallback(async (intersectionId: number) => {
    setLoading(true);
    try {
      const json = await api.forecast(intersectionId);
      setData(json);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Failed to fetch analytics forecast.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchForecast(selectedId);
    const interval = setInterval(() => fetchForecast(selectedId), 10000);
    return () => clearInterval(interval);
  }, [selectedId, fetchForecast]);

  if (error) {
    return (
      <ErrorState
        title="Forecast feed interrupted"
        message={error}
        onRetry={() => fetchForecast(selectedId)}
      />
    );
  }

  if (!data && loading) {
    return (
      <Card className="p-6">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="mt-4 h-72 w-full" />
      </Card>
    );
  }

  if (!data) {
    return (
      <EmptyState
        icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
        title="No forecast data available"
        description="Unable to load forecast projections from the backend."
      />
    );
  }

  const combined = data.combined;
  const chartData = combined.map((item, idx) => {
    const isHistory = item.type === "history";
    const isLastHistory = isHistory && combined[idx + 1]?.type === "forecast";
    const isFirstForecast = !isHistory && combined[idx - 1]?.type === "history";
    const val = metric === "density" ? item.density : item.vehicle_count;

    return {
      label: item.label || item.time,
      historicalVal: isHistory || isFirstForecast ? val : null,
      forecastVal: !isHistory || isLastHistory ? val : null,
    };
  });

  const sourceLabel = getDataSourceLabel(data.data_source, data.is_simulated);
  const sourceTone: BadgeTone =
    data.data_source === "yolo" && !data.is_simulated
      ? "accent"
      : data.data_source === "insufficient_data"
      ? "neutral"
      : "info";

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-6 p-6">
        {/* Header controls */}
        <div className="flex flex-col justify-between gap-4 border-b border-aero-border pb-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-aero-primary">
                Congestion trend & forecast
              </h2>
              <Badge tone={sourceTone}>{sourceLabel}</Badge>
              {loading && (
                <RefreshCw
                  className="h-3.5 w-3.5 animate-spin text-aero-accent"
                  aria-label="Refreshing forecast"
                />
              )}
            </div>
            <p className="mt-1 text-xs text-aero-muted">
              Ordinary least-squares linear extrapolation over the last 60 minutes of data.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="forecast-node-select" className="sr-only">
              Select intersection for forecast
            </label>
            <select
              id="forecast-node-select"
              value={selectedId}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="rounded-control border border-aero-border bg-aero-surface px-3 py-2 text-xs font-medium text-aero-text focus:border-aero-accent focus:outline-none"
            >
              {INTERSECTION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>

            <div
              role="group"
              aria-label="Chart metric selector"
              className="inline-flex rounded-control border border-aero-border bg-aero-bg p-0.5 text-xs font-medium"
            >
              <button
                type="button"
                onClick={() => setMetric("density")}
                className={cn(
                  "rounded-lg px-3 py-1.5 transition-colors",
                  metric === "density"
                    ? "bg-aero-surface text-aero-primary shadow-sm"
                    : "text-aero-muted hover:text-aero-text"
                )}
              >
                Density (%)
              </button>
              <button
                type="button"
                onClick={() => setMetric("vehicle_count")}
                className={cn(
                  "rounded-lg px-3 py-1.5 transition-colors",
                  metric === "vehicle_count"
                    ? "bg-aero-surface text-aero-primary shadow-sm"
                    : "text-aero-muted hover:text-aero-text"
                )}
              >
                Vehicle count
              </button>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => fetchForecast(selectedId)}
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

        {/* Source / methodology note */}
        {data.note && (
          <div className="flex items-start gap-2.5 rounded-xl border border-aero-border bg-aero-bg px-4 py-3 text-xs leading-relaxed text-aero-muted">
            <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-aero-accent" aria-hidden="true" />
            <span>{data.note}</span>
          </div>
        )}

        {/* Responsive chart */}
        {chartData.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
            title="Insufficient history for forecasting"
            description="At least 5 recent traffic logs in the last 60 minutes are required to compute a trend line when simulation mode is disabled."
          />
        ) : (
          <div className="h-[300px] w-full pt-1 text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  stroke="#64748B"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="#64748B"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  tickLine={false}
                  domain={metric === "density" ? [0, 100] : [0, "auto"]}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#E2E8F0",
                    borderRadius: "12px",
                    boxShadow: "0 8px 24px rgba(23, 43, 56, 0.1)",
                    color: "#172B38",
                  }}
                  labelStyle={{ color: "#183447", fontWeight: 600, marginBottom: 4 }}
                />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                <Line
                  type="monotone"
                  dataKey="historicalVal"
                  stroke="#183447"
                  strokeWidth={2.5}
                  dot={{ r: 3, stroke: "#183447", fill: "#FFFFFF", strokeWidth: 2 }}
                  activeDot={{ r: 5 }}
                  name={metric === "density" ? "Historical density (%)" : "Historical vehicles"}
                />
                <Line
                  type="monotone"
                  dataKey="forecastVal"
                  stroke="#397C83"
                  strokeWidth={2.5}
                  strokeDasharray="6 5"
                  dot={{ r: 4, stroke: "#397C83", fill: "#FFFFFF", strokeWidth: 2 }}
                  activeDot={{ r: 6 }}
                  name={metric === "density" ? "Forecast density (%)" : "Forecast vehicles"}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* 5, 15, and 30 minute prediction cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {data.forecast.length === 0 ? (
          <Card className="p-5 md:col-span-3">
            <p className="text-sm text-aero-muted">
              5-, 15-, and 30-minute horizons will appear once sufficient traffic observations are
              available.
            </p>
          </Card>
        ) : (
          data.forecast.map((pt, idx) => {
            const risk = getRiskMeta(pt.density);
            return (
              <Card key={`${pt.label || pt.time}-${idx}`} className="flex flex-col gap-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-aero-primary">{pt.label}</span>
                  <Badge tone={risk.tone}>{risk.label}</Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl bg-aero-bg p-3">
                  <div>
                    <span className="block text-[10px] font-medium uppercase text-aero-muted">
                      Density
                    </span>
                    <span className="text-xl font-bold tabular-nums text-aero-primary">
                      {pt.density}%
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-medium uppercase text-aero-muted">
                      Vehicles
                    </span>
                    <span className="text-xl font-bold tabular-nums text-aero-primary">
                      {pt.vehicle_count}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-aero-muted">
                  <span>Target time (UTC)</span>
                  <span className="font-mono">{pt.time}</span>
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Methodology note */}
      <Card className="bg-aero-soft/40 p-5">
        <h3 className="text-sm font-semibold text-aero-primary">Forecasting methodology</h3>
        <p className="mt-1 text-xs leading-relaxed text-aero-muted">
          AeroMind applies ordinary least-squares linear regression ({data.methodology.replace(/_/g, " ")})
          to the most recent 60 minutes of logged vehicle counts and lane density percentages,
          extrapolating +5, +15, and +30 minute horizons. Density predictions are clamped to 0–100%.
          Linear trend extrapolation is best suited for short-term directional awareness rather than
          modeling sudden incidents or weather events.
        </p>
      </Card>
    </div>
  );
}

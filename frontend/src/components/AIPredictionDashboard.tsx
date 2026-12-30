"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Cpu, Info, Layers, RefreshCw } from "lucide-react";
import { ForecastAnalyticsResponse, api, getDataSourceLabel } from "@/lib/api";

const INTERSECTION_OPTIONS = [
  { id: 1, name: "INT-A (Broadway & 42nd)" },
  { id: 2, name: "INT-B (5th Ave & 34th)" },
  { id: 3, name: "INT-C (FDR Drive & E 34th)" },
  { id: 4, name: "INT-D (Madison Ave & 57th)" },
  { id: 5, name: "INT-E (Lexington & 86th)" },
  { id: 6, name: "INT-F (7th Ave & 23rd St)" },
];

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
      <div
        role="alert"
        className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0b1220]/80 p-8 text-center font-mono text-xs text-rose-300"
      >
        <AlertTriangle className="mb-2 h-8 w-8 text-rose-500" aria-hidden="true" />
        <span className="font-bold uppercase">Analytics Feed Interrupted</span>
        <p className="mt-1 max-w-sm text-slate-400">{error}</p>
        <button
          type="button"
          onClick={() => fetchForecast(selectedId)}
          className="mt-4 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 font-bold text-emerald-400 transition-colors hover:bg-slate-800"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0b1220]/80 p-8 py-16 text-center font-mono">
        <RefreshCw className="mb-3 h-7 w-7 animate-spin text-emerald-400" aria-hidden="true" />
        <span className="text-xs text-slate-300">Loading forecast data...</span>
      </div>
    );
  }

  const combined = data.combined;
  const chartData = combined.map((item, idx) => {
    const isHistory = item.type === "history";
    const isLastHistory = isHistory && combined[idx + 1]?.type === "forecast";
    const isFirstForecast = !isHistory && combined[idx - 1]?.type === "history";
    const val = metric === "density" ? item.density : item.vehicle_count;

    return {
      time: item.time,
      label: item.label || item.time,
      historicalVal: isHistory || isFirstForecast ? val : null,
      forecastVal: !isHistory || isLastHistory ? val : null,
    };
  });

  const getRiskStatus = (density: number) => {
    if (density < 40) {
      return {
        label: "Low Risk",
        bg: "border-emerald-800/50 bg-emerald-950/40 text-emerald-300",
        indicator: "bg-emerald-400",
      };
    }
    if (density < 75) {
      return {
        label: "Moderate / High Congestion",
        bg: "border-amber-800/50 bg-amber-950/40 text-amber-300",
        indicator: "bg-amber-400",
      };
    }
    return {
      label: "Critical Gridlock Risk",
      bg: "border-rose-800/50 bg-rose-950/40 text-rose-300",
      indicator: "bg-rose-400",
    };
  };

  const sourceBadge = getDataSourceLabel(data.data_source, data.is_simulated);

  return (
    <div className="flex flex-col gap-6 rounded-xl border border-slate-800 bg-[#0b1220]/80 p-5 shadow-xl backdrop-blur-md lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-800/80 pb-3 sm:flex-row sm:items-center">
          <div>
            <h3 className="flex flex-wrap items-center gap-2 font-mono text-sm font-semibold uppercase tracking-wider text-slate-200">
              <Cpu className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Congestion Forecasting</span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                  data.data_source === "yolo" && !data.is_simulated
                    ? "border-emerald-500/30 bg-emerald-950/40 text-emerald-300"
                    : data.data_source === "insufficient_data"
                    ? "border-slate-700 bg-slate-900 text-slate-300"
                    : "border-amber-500/30 bg-amber-950/30 text-amber-300"
                }`}
              >
                {sourceBadge}
              </span>
              {loading && (
                <RefreshCw
                  className="h-3 w-3 animate-spin text-emerald-400/80"
                  aria-label="Refreshing forecast"
                />
              )}
            </h3>
            <p className="mt-1 font-mono text-[10px] text-slate-400">
              Method: {data.methodology.replace(/_/g, " ")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
            <label htmlFor="forecast-intersection" className="sr-only">
              Select intersection for forecasting
            </label>
            <select
              id="forecast-intersection"
              value={selectedId}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              {INTERSECTION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>

            <div className="flex rounded-lg border border-slate-800 bg-slate-950/80 p-0.5 font-bold">
              <button
                type="button"
                onClick={() => setMetric("density")}
                className={`rounded-md px-3 py-1 transition-colors ${
                  metric === "density"
                    ? "border border-slate-700 bg-slate-900 text-emerald-400"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                DENSITY (%)
              </button>
              <button
                type="button"
                onClick={() => setMetric("vehicle_count")}
                className={`rounded-md px-3 py-1 transition-colors ${
                  metric === "vehicle_count"
                    ? "border border-slate-700 bg-slate-900 text-emerald-400"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                VEHICLES
              </button>
            </div>
          </div>
        </div>

        {data.note && (
          <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 font-mono text-[10px] text-slate-300">
            <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-400" aria-hidden="true" />
            <span>{data.note}</span>
          </div>
        )}

        {chartData.length === 0 ? (
          <div className="flex h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-slate-950/40 text-center font-mono text-xs text-slate-400">
            <span>Insufficient recent logs to plot a forecast chart.</span>
            <span className="mt-1 text-[10px] text-slate-500">
              Upload video telemetry or enable SIMULATION_MODE on the backend.
            </span>
          </div>
        ) : (
          <div className="mt-1 h-[240px] w-full font-mono text-[10px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" strokeOpacity={0.25} />
                <XAxis dataKey="label" stroke="#94a3b8" />
                <YAxis
                  stroke="#94a3b8"
                  domain={metric === "density" ? [0, 100] : [0, "auto"]}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#070b13",
                    borderColor: "#334155",
                    borderRadius: "8px",
                    color: "#e2e8f0",
                  }}
                  labelStyle={{ color: "#cbd5e1", fontWeight: "bold" }}
                />
                <Line
                  type="monotone"
                  dataKey="historicalVal"
                  stroke="#94a3b8"
                  strokeWidth={2}
                  dot={{ r: 3, stroke: "#64748b", fill: "#0f172a" }}
                  name={metric === "density" ? "Historical Density (%)" : "Historical Count"}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="forecastVal"
                  stroke={metric === "density" ? "#10b981" : "#f59e0b"}
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  dot={{
                    r: 4,
                    stroke: metric === "density" ? "#10b981" : "#f59e0b",
                    fill: "#0f172a",
                  }}
                  name={metric === "density" ? "Forecast Density (%)" : "Forecast Count"}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="flex w-full flex-col gap-3 border-t border-slate-800/80 pt-4 lg:w-[270px] lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        <h4 className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
          <Layers className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          Forecast Risk Matrix
        </h4>

        {data.forecast.length === 0 ? (
          <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-4 font-mono text-[10px] text-slate-400">
            No forecast horizons available until sufficient observations are recorded.
          </div>
        ) : (
          <div className="flex flex-col gap-3 font-mono">
            {data.forecast.map((pt, idx) => {
              const risk = getRiskStatus(pt.density);
              return (
                <div
                  key={`${pt.label || pt.time}-${idx}`}
                  className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold uppercase text-white">{pt.label}</span>
                    <span className="text-[9px] text-slate-400">{pt.time}</span>
                  </div>
                  <div
                    className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[9px] font-semibold uppercase ${risk.bg}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${risk.indicator}`} />
                    {risk.label}
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-800/80 pt-1.5 text-[9px] text-slate-400">
                    <span>Vehicles: {pt.vehicle_count}</span>
                    <span>Density: {pt.density}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

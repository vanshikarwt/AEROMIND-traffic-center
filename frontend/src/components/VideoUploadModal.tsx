"use client";

import React, { DragEvent, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Film,
  Info,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { ApiError, TrafficLog, api, getDataSourceLabel } from "@/lib/api";
import { Badge, Button } from "@/components/ui/primitives";

interface VideoUploadModalProps {
  onClose: () => void;
  onSuccess: (intersectionId: number, logData: TrafficLog) => void;
  onRequireLogin?: () => void;
  token: string | null;
}

const INTERSECTIONS = [
  { id: 1, name: "Intersection A (Broadway & 42nd)" },
  { id: 2, name: "Intersection B (5th Ave & 34th)" },
  { id: 3, name: "Intersection C (FDR Drive & E 34th)" },
  { id: 4, name: "Intersection D (Madison Ave & 57th)" },
  { id: 5, name: "Intersection E (Lexington & 86th)" },
  { id: 6, name: "Intersection F (7th Ave & 23rd St)" },
];

const ALLOWED_EXTENSIONS = ["mp4", "avi", "mov", "mkv"];
const MAX_SIZE_MB = 50;

const DEFAULT_LANE_POLYGON = [
  [100.0, 100.0],
  [500.0, 100.0],
  [600.0, 400.0],
  [50.0, 400.0],
];

export default function VideoUploadModal({
  onClose,
  onSuccess,
  onRequireLogin,
  token,
}: VideoUploadModalProps) {
  const [selectedIntersectionId, setSelectedIntersectionId] = useState<number>(1);
  const [file, setFile] = useState<File | null>(null);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrafficLog | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, onClose]);

  const handleDrag = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    if (e.dataTransfer.files?.[0]) {
      validateAndSetFile(e.dataTransfer.files[0]);
    }
  };

  const validateAndSetFile = (candidate: File) => {
    setError(null);
    setResult(null);
    const extension = candidate.name.split(".").pop()?.toLowerCase() || "";
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setError(`Unsupported format. Please choose ${ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(", ")}.`);
      setFile(null);
      return;
    }
    if (candidate.size === 0) {
      setError("The selected file is empty.");
      setFile(null);
      return;
    }
    if (candidate.size > MAX_SIZE_MB * 1024 * 1024) {
      setError(`File exceeds the ${MAX_SIZE_MB}MB server upload limit.`);
      setFile(null);
      return;
    }
    setFile(candidate);
  };

  const handleUpload = async () => {
    if (!token) {
      setError("Sign in as a Traffic Operator or Admin to analyze video feeds.");
      onRequireLogin?.();
      return;
    }
    if (!file) {
      setError("Please select or drop a traffic video file first.");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("lane_polygon", JSON.stringify(DEFAULT_LANE_POLYGON));

    try {
      const log = await api.uploadVideo(selectedIntersectionId, formData, token);
      setResult(log);
      onSuccess(selectedIntersectionId, log);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError("Session expired or unauthorized. Please sign in again.");
          onRequireLogin?.();
        } else if (err.status === 403) {
          setError("Forbidden: Requires Traffic Operator or Admin role.");
        } else if (err.status === 413) {
          setError(`File exceeds the ${MAX_SIZE_MB}MB upload limit.`);
        } else if (err.status === 503) {
          setError(
            "AI detection is unavailable on this server and simulation mode is turned off."
          );
        } else {
          setError(err.message);
        }
      } else {
        setError("Failed to upload video. Please verify your connection and try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#183447]/35 p-4 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="flex w-full max-w-lg flex-col gap-5 rounded-panel border border-aero-border bg-aero-surface p-6 shadow-hero sm:p-7">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-aero-border pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-aero-accent/10 text-aero-accent">
              <Film className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="upload-title" className="text-lg font-semibold text-aero-primary">
                Analyze traffic video
              </h2>
              <p className="text-xs text-aero-muted">
                First-frame density and queue estimation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close video analysis dialog"
            className="rounded-xl p-1.5 text-aero-muted transition-colors hover:bg-aero-soft hover:text-aero-primary disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Limitations notice */}
        <div className="flex items-start gap-2.5 rounded-xl border border-aero-border bg-aero-bg px-3.5 py-2.5 text-xs leading-relaxed text-aero-muted">
          <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-aero-accent" aria-hidden="true" />
          <span>
            This endpoint analyzes <strong>only the first readable frame</strong>. YOLOv8 runs
            when <code className="rounded bg-white px-1 py-0.5 font-mono text-aero-primary">ENABLE_AI_DETECTION=true</code>{" "}
            and optional CV libraries are installed; otherwise results are explicitly labeled{" "}
            <strong>Simulated</strong> (or return HTTP 503 if simulation is disabled).
          </span>
        </div>

        {/* Processing state */}
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <Loader2 className="h-10 w-10 animate-spin text-aero-accent" aria-hidden="true" />
            <span className="text-sm font-semibold text-aero-primary">
              Uploading & analyzing video...
            </span>
            <span className="text-xs text-aero-muted">
              Validating file and computing lane density metrics
            </span>
          </div>
        ) : result ? (
          /* Results summary */
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Analysis complete
              </span>
              <Badge tone={result.is_simulated ? "info" : "accent"}>
                {getDataSourceLabel(result.data_source, result.is_simulated)}
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-3 rounded-2xl bg-aero-bg p-4 text-center">
              <div>
                <span className="block text-[10px] font-medium uppercase text-aero-muted">
                  Vehicles
                </span>
                <span className="mt-1 block text-2xl font-bold text-aero-primary">
                  {result.vehicle_count}
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-medium uppercase text-aero-muted">
                  Density
                </span>
                <span className="mt-1 block text-2xl font-bold text-aero-primary">
                  {result.density_percentage !== null
                    ? `${Math.round(result.density_percentage)}%`
                    : `${Math.round(result.density * 100)}%`}
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-medium uppercase text-aero-muted">
                  Level
                </span>
                <span className="mt-1 block text-base font-bold text-aero-accent">
                  {result.congestion_level}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2.5">
              <Button
                variant="secondary"
                onClick={() => {
                  setResult(null);
                  setFile(null);
                }}
              >
                Analyze another
              </Button>
              <Button variant="primary" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          /* Upload form */
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="upload-node-select" className="text-xs font-medium text-aero-text">
                Target intersection
              </label>
              <select
                id="upload-node-select"
                value={selectedIntersectionId}
                onChange={(e) => setSelectedIntersectionId(Number(e.target.value))}
                className="rounded-control border border-aero-border bg-aero-bg px-3.5 py-2.5 text-sm text-aero-text focus:border-aero-accent focus:bg-aero-surface focus:outline-none"
              >
                {INTERSECTIONS.map((node) => (
                  <option key={node.id} value={node.id}>
                    {node.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-aero-text">Video file</span>
              <div
                role="button"
                tabIndex={0}
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-card border-2 border-dashed p-7 text-center transition-colors focus-visible:outline-aero-accent ${
                  isDragActive
                    ? "border-aero-accent bg-aero-accent/5"
                    : file
                    ? "border-aero-accent/50 bg-aero-soft/40"
                    : "border-aero-border bg-aero-bg/70 hover:border-aero-secondary"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".mp4,.avi,.mov,.mkv"
                  onChange={(e) => {
                    if (e.target.files?.[0]) validateAndSetFile(e.target.files[0]);
                  }}
                  className="hidden"
                />

                {file ? (
                  <>
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-aero-accent/15 text-aero-accent">
                      <Check className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="max-w-sm truncate text-sm font-semibold text-aero-primary">
                      {file.name}
                    </span>
                    <span className="text-xs text-aero-muted">
                      {(file.size / (1024 * 1024)).toFixed(2)} MB · Click to replace
                    </span>
                  </>
                ) : (
                  <>
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-aero-secondary shadow-sm">
                      <Upload className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="text-sm font-semibold text-aero-primary">
                      Drag and drop or click to select
                    </span>
                    <span className="text-xs text-aero-muted">
                      .mp4, .avi, .mov, .mkv · Max {MAX_SIZE_MB}MB
                    </span>
                  </>
                )}
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-1">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleUpload} disabled={!file}>
                Analyze video
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

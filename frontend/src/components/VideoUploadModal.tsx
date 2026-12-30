"use client";

import React, { DragEvent, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Film, Info, Loader2, Upload, X } from "lucide-react";
import { ApiError, TrafficLog, api } from "@/lib/api";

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
  const [resultNotice, setResultNotice] = useState<string | null>(null);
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
    setResultNotice(null);
    const extension = candidate.name.split(".").pop()?.toLowerCase() || "";
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setError(`Supported formats: ${ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(", ")}`);
      setFile(null);
      return;
    }
    if (candidate.size === 0) {
      setError("The selected file is empty.");
      setFile(null);
      return;
    }
    if (candidate.size > MAX_SIZE_MB * 1024 * 1024) {
      setError(`File size exceeds the ${MAX_SIZE_MB}MB upload limit.`);
      setFile(null);
      return;
    }
    setFile(candidate);
  };

  const handleUpload = async () => {
    if (!token) {
      setError("Sign in as a Traffic Operator or Admin to process video feeds.");
      onRequireLogin?.();
      return;
    }
    if (!file) {
      setError("Please select or drop a traffic video file first.");
      return;
    }

    setLoading(true);
    setError(null);
    setResultNotice(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("lane_polygon", JSON.stringify(DEFAULT_LANE_POLYGON));

    try {
      const result = await api.uploadVideo(selectedIntersectionId, formData, token);
      onSuccess(selectedIntersectionId, result);
      setResultNotice(
        result.is_simulated
          ? "Saved using simulated fallback (AI detection disabled on server)."
          : "Saved using YOLO vehicle detection."
      );
      setTimeout(onClose, 900);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError("Session expired or unauthorized. Please sign in again.");
          onRequireLogin?.();
        } else if (err.status === 403) {
          setError("Forbidden: Requires Traffic Operator or Admin privileges.");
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="relative flex w-full max-w-lg flex-col gap-5 overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1220] p-6 shadow-[0_0_50px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-2">
              <Film className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="upload-modal-title"
                className="font-mono text-base font-bold uppercase tracking-tight text-white"
              >
                Analyze Traffic Video Feed
              </h2>
              <p className="font-mono text-[11px] text-slate-400">
                Single-Frame Density & Queue Estimator
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close video upload modal"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 font-mono text-[10px] leading-relaxed text-slate-300">
          <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-400" aria-hidden="true" />
          <span>
            Uses YOLOv8 only when <code className="text-slate-100">ENABLE_AI_DETECTION=true</code>{" "}
            and optional CV packages are installed. Otherwise results are explicitly tagged{" "}
            <strong className="text-amber-300">Simulated</strong> (or rejected with HTTP 503 when
            simulation mode is off).
          </span>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-4 py-12 font-mono">
            <Loader2 className="h-12 w-12 animate-spin text-emerald-400" aria-hidden="true" />
            <div className="flex flex-col gap-1 text-center">
              <span className="text-sm font-bold tracking-wider text-white">
                Uploading & Processing...
              </span>
              <span className="text-[10px] text-slate-400">
                Validating file, computing polygon density & queue metrics
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-4 font-mono text-xs">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="upload-intersection"
                  className="font-semibold uppercase tracking-wider text-slate-300"
                >
                  Target Intersection
                </label>
                <select
                  id="upload-intersection"
                  value={selectedIntersectionId}
                  onChange={(e) => setSelectedIntersectionId(Number(e.target.value))}
                  className="cursor-pointer rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 font-sans text-sm text-slate-200 focus:border-emerald-500 focus:outline-none"
                >
                  {INTERSECTIONS.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-semibold uppercase tracking-wider text-slate-300">
                  Video File
                </span>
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
                  className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-7 text-center transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                    isDragActive
                      ? "border-emerald-500 bg-emerald-500/10"
                      : file
                      ? "border-emerald-500/40 bg-slate-950/60"
                      : "border-slate-800 bg-slate-950/40 hover:border-slate-700"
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
                      <div className="rounded-full border border-emerald-500/30 bg-emerald-500/10 p-2.5">
                        <Check className="h-5 w-5 text-emerald-400" aria-hidden="true" />
                      </div>
                      <span className="max-w-sm truncate text-xs font-semibold text-slate-100">
                        {file.name}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {(file.size / (1024 * 1024)).toFixed(2)} MB {"//"} Click to replace
                      </span>
                    </>
                  ) : (
                    <>
                      <div className="rounded-full border border-slate-800 bg-slate-900 p-2.5">
                        <Upload className="h-5 w-5 text-slate-400" aria-hidden="true" />
                      </div>
                      <span className="font-semibold text-slate-200">
                        Drag and drop or click to browse
                      </span>
                      <span className="text-[10px] uppercase text-slate-400">
                        .mp4, .avi, .mov, .mkv {"//"} Max {MAX_SIZE_MB}MB
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {resultNotice && (
              <div
                role="status"
                className="rounded-lg border border-emerald-800/60 bg-emerald-950/30 p-3 font-mono text-[11px] text-emerald-300"
              >
                {resultNotice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-900/50 bg-rose-950/30 p-3 font-mono text-[11px] text-rose-300"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-3 font-mono text-xs">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-800 bg-slate-900 px-4 py-2.5 text-slate-300 transition-colors hover:border-slate-700 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleUpload}
                disabled={!file}
                className="rounded-lg border border-emerald-500/30 bg-emerald-600 px-5 py-2.5 font-bold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:border-slate-800 disabled:bg-slate-900 disabled:text-slate-500"
              >
                Analyze Video
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

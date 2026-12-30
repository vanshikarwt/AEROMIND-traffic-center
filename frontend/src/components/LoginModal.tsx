"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Loader2, Lock, Shield, X } from "lucide-react";
import { ApiError, TokenResponse, api } from "@/lib/api";

interface LoginModalProps {
  onClose: () => void;
  onSuccess: (session: TokenResponse) => void;
}

export default function LoginModal({ onClose, onSuccess }: LoginModalProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usernameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    usernameInputRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [loading, onClose]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setError("Please enter both your username and password.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const session = await api.login(trimmedUsername, password);
      setPassword("");
      onSuccess(session);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429 && err.retryAfter) {
          setError(`Too many login attempts. Please wait ${err.retryAfter}s and try again.`);
        } else {
          setError(err.message);
        }
      } else {
        setError("Unable to reach authentication server. Please try again.");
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
      aria-labelledby="login-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="relative flex w-full max-w-md flex-col gap-5 overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1220] p-6 shadow-[0_0_50px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-2">
              <Shield className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="login-modal-title"
                className="font-mono text-base font-bold uppercase tracking-tight text-white"
              >
                Operator Sign In
              </h2>
              <p className="font-mono text-[11px] text-slate-400">
                JWT Role-Based Access Control
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close sign in dialog"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="login-username"
              className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Username
            </label>
            <input
              ref={usernameInputRef}
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              required
              disabled={loading}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your username"
              className="rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 transition-colors hover:border-slate-700 focus:border-emerald-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="login-password"
              className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                disabled={loading}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2.5 pl-3.5 pr-11 text-sm text-slate-100 placeholder-slate-500 transition-colors hover:border-slate-700 focus:border-emerald-500 focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 transition-colors hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-900/50 bg-rose-950/30 px-3.5 py-2.5 font-mono text-xs text-rose-300"
            >
              {error}
            </div>
          )}

          <p className="rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
            Accounts are configured server-side via{" "}
            <code className="rounded bg-slate-900 px-1 py-0.5 text-slate-200">
              AUTH_USERS_JSON
            </code>
            . Credentials are never embedded in the frontend.
          </p>

          <div className="flex items-center justify-end gap-3 pt-1 font-mono text-xs">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg border border-slate-800 bg-slate-900 px-4 py-2.5 text-slate-300 transition-colors hover:border-slate-700 hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-600 px-5 py-2.5 font-bold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Loader2, Lock, Shield, X } from "lucide-react";
import { ApiError, TokenResponse, api } from "@/lib/api";
import { Button } from "@/components/ui/primitives";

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
  const usernameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    usernameRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [loading, onClose]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = username.trim();
    if (!trimmed || !password) {
      setError("Please enter both your username and password.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const session = await api.login(trimmed, password);
      setPassword("");
      onSuccess(session);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429 && err.retryAfter) {
          setError(`Too many sign-in attempts. Please wait ${err.retryAfter}s and try again.`);
        } else {
          setError(err.message);
        }
      } else {
        setError("Unable to reach the authentication service. Please try again.");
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
      aria-labelledby="login-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="flex w-full max-w-md flex-col gap-5 rounded-panel border border-aero-border bg-aero-surface p-6 shadow-hero sm:p-7">
        <div className="flex items-start justify-between gap-3 border-b border-aero-border pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-aero-accent/10 text-aero-accent">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="login-title" className="text-lg font-semibold text-aero-primary">
                Sign in to AeroMind
              </h2>
              <p className="text-xs text-aero-muted">
                Authorized access for operators and administrators
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close sign in dialog"
            className="rounded-xl p-1.5 text-aero-muted transition-colors hover:bg-aero-soft hover:text-aero-primary disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-username" className="text-xs font-medium text-aero-text">
              Username
            </label>
            <input
              ref={usernameRef}
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              required
              disabled={loading}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              className="rounded-control border border-aero-border bg-aero-bg px-3.5 py-2.5 text-sm text-aero-text placeholder-slate-400 transition-colors focus:border-aero-accent focus:bg-aero-surface focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-password" className="text-xs font-medium text-aero-text">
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
                placeholder="Enter password"
                className="w-full rounded-control border border-aero-border bg-aero-bg py-2.5 pl-3.5 pr-11 text-sm text-aero-text placeholder-slate-400 transition-colors focus:border-aero-accent focus:bg-aero-surface focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-aero-muted transition-colors hover:bg-aero-soft hover:text-aero-primary"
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
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          <p className="rounded-xl bg-aero-bg px-3.5 py-2.5 text-[11px] leading-relaxed text-aero-muted">
            User accounts are configured server-side via{" "}
            <code className="rounded bg-white px-1 py-0.5 font-mono text-aero-primary">
              AUTH_USERS_JSON
            </code>
            . No credentials are stored in this frontend.
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <Button variant="secondary" size="md" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Signing in...
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Sign in
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

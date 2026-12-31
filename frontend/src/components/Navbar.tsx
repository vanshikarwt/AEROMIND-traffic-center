"use client";

import React, { useEffect, useState } from "react";
import { LogOut, Menu, Upload, User, X } from "lucide-react";
import { CurrentUser } from "@/lib/api";
import { Badge, Button, cn } from "@/components/ui/primitives";

export type NavSection =
  | "overview"
  | "intersections"
  | "signals"
  | "forecasts"
  | "emergency";

interface NavbarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  currentUser: CurrentUser | null;
  onOpenLogin: () => void;
  onLogout: () => void;
  onOpenUpload: () => void;
  isOnline: boolean | null;
}

const NAV_ITEMS: { id: NavSection; label: string; ariaLabel?: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "intersections", label: "Intersections" },
  { id: "signals", label: "Signals" },
  { id: "forecasts", label: "Forecasts" },
  { id: "emergency", label: "Emergency simulation", ariaLabel: "Emergency simulation" },
];

export default function Navbar({
  activeSection,
  onSelectSection,
  currentUser,
  onOpenLogin,
  onLogout,
  onOpenUpload,
  isOnline,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleNavigate = (section: NavSection) => {
    onSelectSection(section);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-aero-border/80 bg-aero-surface/90 backdrop-blur-md">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          type="button"
          onClick={() => handleNavigate("overview")}
          className="group flex items-center gap-2.5 rounded-xl text-left focus-visible:outline-aero-accent"
          aria-label="AeroMind Traffic Center home"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-aero-primary text-white shadow-sm transition-transform duration-200 group-hover:scale-[1.03]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
              <path
                d="M12 3v5M12 16v5M3 12h5M16 12h5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-[15px] font-bold tracking-tight text-aero-primary">
              AeroMind
            </span>
            <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-aero-muted">
              Traffic Center
            </span>
          </span>
        </button>

        {/* Desktop navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 lg:flex"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                aria-current={isActive ? "page" : undefined}
                aria-label={item.ariaLabel}
                className={cn(
                  "rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-aero-soft text-aero-primary"
                    : "text-aero-muted hover:bg-aero-soft/70 hover:text-aero-text"
                )}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Desktop actions */}
        <div className="hidden items-center gap-2.5 lg:flex">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-aero-border bg-aero-bg px-2.5 py-1 text-xs font-medium text-aero-muted"
            title={
              isOnline === null
                ? "Checking API status"
                : isOnline
                ? "Backend API online"
                : "Backend API offline"
            }
          >
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                isOnline === null
                  ? "bg-slate-400"
                  : isOnline
                  ? "bg-emerald-500"
                  : "bg-rose-500"
              )}
              aria-hidden="true"
            />
            {isOnline === null ? "Sync" : isOnline ? "API Online" : "Offline"}
          </span>

          <Button variant="secondary" size="sm" onClick={onOpenUpload}>
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Analyze video
          </Button>

          {currentUser ? (
            <div className="flex items-center gap-2 rounded-full border border-aero-border bg-aero-surface py-1 pl-3 pr-1.5">
              <User className="h-3.5 w-3.5 text-aero-secondary" aria-hidden="true" />
              <span className="max-w-[110px] truncate text-xs font-medium text-aero-text">
                {currentUser.username}
              </span>
              <Badge tone="accent" className="px-2 py-0 text-[10px]">
                {currentUser.role}
              </Badge>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                className="rounded-full p-1 text-aero-muted transition-colors hover:bg-rose-50 hover:text-rose-600"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <Button variant="primary" size="sm" onClick={onOpenLogin}>
              Sign in
            </Button>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav-drawer"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-aero-border bg-aero-surface text-aero-primary transition-colors hover:bg-aero-soft lg:hidden"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="border-t border-aero-border bg-aero-surface px-4 pb-5 pt-3 shadow-soft lg:hidden"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "w-full rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors",
                    isActive
                      ? "bg-aero-soft text-aero-primary"
                      : "text-aero-muted hover:bg-aero-soft/60 hover:text-aero-text"
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="mt-4 flex flex-col gap-2.5 border-t border-aero-border pt-4">
            <div className="flex items-center justify-between text-xs text-aero-muted">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    isOnline === null
                      ? "bg-slate-400"
                      : isOnline
                      ? "bg-emerald-500"
                      : "bg-rose-500"
                  )}
                  aria-hidden="true"
                />
                {isOnline === null
                  ? "Checking API status..."
                  : isOnline
                  ? "Backend API Online"
                  : "Backend API Offline"}
              </span>
              {currentUser && (
                <Badge tone="accent" className="text-[10px]">
                  {currentUser.role}
                </Badge>
              )}
            </div>

            <Button
              variant="secondary"
              size="md"
              className="w-full"
              onClick={() => {
                setMobileOpen(false);
                onOpenUpload();
              }}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Analyze video
            </Button>

            {currentUser ? (
              <Button
                variant="ghost"
                size="md"
                className="w-full text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                onClick={() => {
                  setMobileOpen(false);
                  onLogout();
                }}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out ({currentUser.username})
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                className="w-full"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenLogin();
                }}
              >
                Sign in
              </Button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

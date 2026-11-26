"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  KeyRound,
  Laptop,
  Play,
  RefreshCw,
  Search,
  Server,
  Shield,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { api, cacheSessionPayload, getStoredToken, setStoredToken } from "@/lib/api";
import type { AuditLog, Device, PublicUser } from "@/lib/types";
import { AppShell, type NavTab } from "./AppShell";
import { HostAgentView } from "./HostAgentView";

export function DeviceDashboard() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  // Auth form state
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Dashboard state
  const [activeTab, setActiveTab] = useState<NavTab>("devices");
  const [devices, setDevices] = useState<Device[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [osFilter, setOsFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modals
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [newDeviceName, setNewDeviceName] = useState("");
  const [newDeviceOs, setNewDeviceOs] = useState<Device["os_platform"]>("linux");

  const [unattendedTarget, setUnattendedTarget] = useState<Device | null>(null);
  const [unattendedEnabled, setUnattendedEnabled] = useState(false);
  const [unattendedSecret, setUnattendedSecret] = useState("");

  const [connectTarget, setConnectTarget] = useState<Device | null>(null);
  const [connectMode, setConnectMode] = useState<"attended" | "unattended">("attended");
  const [connectSecret, setConnectSecret] = useState("");
  const [quickCode, setQuickCode] = useState("");
  const [sessionBusy, setSessionBusy] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoadingData(true);
    setBannerError(null);
    try {
      const [devs, logs] = await Promise.all([api.listDevices(), api.listAuditLogs()]);
      setDevices(devs);
      setAuditLogs(logs);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to load devices");
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const token = getStoredToken();
    if (!token) {
      queueMicrotask(() => {
        if (active) setAuthChecked(true);
      });
      return () => {
        active = false;
      };
    }
    api
      .me()
      .then((u) => {
        if (!active) return;
        setUser(u);
        void loadWorkspace();
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, [loadWorkspace]);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (osFilter !== "all" && d.os_platform !== osFilter) return false;
      if (statusFilter === "online" && !d.online) return false;
      if (statusFilter === "offline" && d.online) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.device_code.toLowerCase().includes(q) ||
        d.os_platform.toLowerCase().includes(q)
      );
    });
  }, [devices, searchQuery, osFilter, statusFilter]);

  const onlineCount = useMemo(() => devices.filter((d) => d.online).length, [devices]);
  const unattendedCount = useMemo(
    () => devices.filter((d) => d.unattended_enabled).length,
    [devices]
  );

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res =
        authMode === "login"
          ? await api.login(email, password)
          : await api.register(email, displayName, password);
      setStoredToken(res.token);
      setUser(res.user);
      await loadWorkspace();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDemoLogin() {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await api.login("operator@nexusdesk.io", "demo1234");
      setStoredToken(res.token);
      setUser(res.user);
      await loadWorkspace();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Demo sign-in failed");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleCreateDevice(e: React.FormEvent) {
    e.preventDefault();
    setBannerError(null);
    try {
      await api.registerDevice(newDeviceName, newDeviceOs);
      setNewDeviceName("");
      setShowRegisterModal(false);
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to register device");
    }
  }

  async function handleSaveUnattended(e: React.FormEvent) {
    e.preventDefault();
    if (!unattendedTarget) return;
    setBannerError(null);
    try {
      await api.updateUnattended(
        unattendedTarget.id,
        unattendedEnabled,
        unattendedSecret || undefined
      );
      setUnattendedTarget(null);
      setUnattendedSecret("");
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to update unattended policy");
    }
  }

  async function handleStartSession(e: React.FormEvent) {
    e.preventDefault();
    setBannerError(null);
    setSessionBusy(true);
    try {
      const payload = await api.createSession({
        deviceId: connectTarget?.id,
        deviceCode: connectTarget ? undefined : quickCode,
        accessMode: connectMode,
        unattendedSecret: connectMode === "unattended" ? connectSecret : undefined,
      });
      cacheSessionPayload(payload);
      setConnectTarget(null);
      router.push(`/session/${payload.session.id}`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to establish session");
    } finally {
      setSessionBusy(false);
    }
  }

  async function handleDeleteDevice(deviceId: string) {
    setBannerError(null);
    try {
      await api.deleteDevice(deviceId);
      setConfirmDeleteId(null);
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to remove device");
    }
  }

  if (!authChecked) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-background text-muted-foreground text-sm">
        Initializing workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4 bg-background">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-6"
        >
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-balance">
              NexusDesk Remote Control
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Sign in to manage endpoints, unattended policies, and WebRTC remote sessions.
            </p>
          </div>

          <div className="grid grid-cols-2 rounded-xl bg-muted p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMode("login");
                setAuthError(null);
              }}
              className={`h-10 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                authMode === "login"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode("register");
                setAuthError(null);
              }}
              className={`h-10 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                authMode === "register"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Create Account
            </button>
          </div>

          {authError && (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authMode === "register" && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="text-sm font-medium block">
                  Display Name
                </label>
                <input
                  id="auth-name"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="text-sm font-medium block">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@nexusdesk.io"
                className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="text-sm font-medium block">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:opacity-95 disabled:opacity-50 transition whitespace-nowrap"
            >
              {authBusy ? "Authenticating..." : authMode === "login" ? "Sign In" : "Create Account"}
            </button>
          </form>

          <div className="pt-4 border-t border-border space-y-2">
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleDemoLogin()}
              className="w-full h-11 rounded-xl border border-border bg-surface text-foreground text-sm font-medium hover:bg-muted transition whitespace-nowrap"
            >
              Continue with Demo Operator
            </button>
            <p className="text-xs text-muted-foreground text-center">
              Demo credentials: <span className="font-mono">operator@nexusdesk.io</span> · Unattended PIN:{" "}
              <span className="font-mono">nexus123</span>
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <AppShell
      user={user}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onOpenRegisterModal={() => setShowRegisterModal(true)}
      onLogout={() => {
        setStoredToken(null);
        setUser(null);
      }}
    >
      {bannerError && (
        <div className="mb-5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive flex items-center justify-between gap-3">
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            aria-label="Dismiss error"
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-destructive/15 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeTab === "devices" && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-balance">
                Managed Endpoints
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Attended consent and unattended WebRTC remote access across registered workstations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadWorkspace()}
              className="h-10 px-4 rounded-xl border border-border bg-card text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-muted transition whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? "animate-spin" : ""}`} />
              <span>Refresh Status</span>
            </button>
          </div>

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="text-xs font-medium text-muted-foreground">Registered Hosts</div>
              <div className="mt-1.5 text-2xl font-semibold font-display tabular-nums">
                {devices.length}
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="text-xs font-medium text-muted-foreground">Online Endpoints</div>
              <div className="mt-1.5 text-2xl font-semibold font-display text-success tabular-nums">
                {onlineCount}
              </div>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="text-xs font-medium text-muted-foreground">Unattended Ready</div>
              <div className="mt-1.5 text-2xl font-semibold font-display text-primary tabular-nums">
                {unattendedCount}
              </div>
            </div>
          </div>

          {/* Search & Filter Controls */}
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by hostname or 9-digit device code..."
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-border bg-card text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-muted rounded-xl shrink-0">
              {(["all", "online", "offline"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`h-9 px-3.5 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by operating system"
              value={osFilter}
              onChange={(e) => setOsFilter(e.target.value)}
              className="h-11 px-3.5 rounded-xl border border-border bg-card text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
            >
              <option value="all">All Platforms</option>
              <option value="windows">Windows</option>
              <option value="macos">macOS</option>
              <option value="linux">Linux</option>
            </select>
          </div>

          {/* Device Grid */}
          {loadingData && devices.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-44 rounded-2xl border border-border bg-card animate-pulse p-5"
                />
              ))}
            </div>
          ) : filteredDevices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-3">
              <Server className="w-10 h-10 text-muted-foreground mx-auto" />
              <div className="font-medium font-display">No matching endpoints found</div>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Register a workstation or server to generate a 9-digit device code and configure
                unattended access.
              </p>
              <button
                type="button"
                onClick={() => setShowRegisterModal(true)}
                className="h-10 px-5 rounded-xl bg-primary text-primary-foreground text-sm font-medium whitespace-nowrap"
              >
                Register First Device
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredDevices.map((device) => (
                <div
                  key={device.id}
                  className="rounded-2xl border border-border bg-card p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-surface border border-border flex items-center justify-center shrink-0">
                          <Laptop className="w-5 h-5 text-primary" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold font-display truncate">{device.name}</div>
                          <div className="text-xs font-mono text-muted-foreground tabular-nums">
                            {device.device_code}
                          </div>
                        </div>
                      </div>

                      <div
                        className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${
                          device.online ? "text-success" : "text-muted-foreground"
                        }`}
                      >
                        {device.online ? (
                          <Wifi className="w-3.5 h-3.5" />
                        ) : (
                          <WifiOff className="w-3.5 h-3.5" />
                        )}
                        <span>{device.online ? "Online" : "Offline"}</span>
                      </div>
                    </div>

                    {/* Clean Unboxed Metadata Line (Zero-Pill Compliance) */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span className="capitalize">{device.os_platform}</span>
                      <span aria-hidden="true">·</span>
                      <span>{device.architecture}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">v{device.agent_version}</span>
                      {device.unattended_enabled && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-primary inline-flex items-center gap-1 font-medium">
                            <Shield className="w-3 h-3" /> Unattended
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {confirmDeleteId === device.id ? (
                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-border">
                      <span className="text-xs text-destructive font-medium">Remove endpoint?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-9 px-3 rounded-lg border border-border text-xs font-medium hover:bg-muted whitespace-nowrap"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDevice(device.id)}
                          className="h-9 px-3 rounded-lg bg-destructive text-white text-xs font-medium hover:opacity-95 whitespace-nowrap"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 pt-3 border-t border-border">
                      <button
                        type="button"
                        disabled={!device.online}
                        onClick={() => {
                          setConnectTarget(device);
                          setConnectMode(device.unattended_enabled ? "unattended" : "attended");
                          setConnectSecret("");
                        }}
                        className="flex-1 h-10 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-40 transition whitespace-nowrap"
                      >
                        <Play className="w-4 h-4 shrink-0" />
                        <span>Connect</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Configure unattended access for ${device.name}`}
                        onClick={() => {
                          setUnattendedTarget(device);
                          setUnattendedEnabled(device.unattended_enabled);
                          setUnattendedSecret("");
                        }}
                        className="w-10 h-10 rounded-xl border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition shrink-0"
                      >
                        <KeyRound className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${device.name}`}
                        onClick={() => setConfirmDeleteId(device.id)}
                        className="w-10 h-10 rounded-xl border border-border flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-muted transition shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "connect" && (
        <div className="max-w-lg mx-auto rounded-2xl border border-border bg-card p-6 space-y-5">
          <div>
            <h1 className="font-display text-xl font-semibold">Quick Remote Connect</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Enter a 9-digit device code to initiate an attended or unattended WebRTC session.
            </p>
          </div>
          <form onSubmit={handleStartSession} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="quick-code" className="text-sm font-medium block">
                Device Code
              </label>
              <input
                id="quick-code"
                required
                value={quickCode}
                onChange={(e) => setQuickCode(e.target.value)}
                placeholder="482-910-337"
                className="w-full h-11 rounded-xl border border-border bg-background px-3.5 font-mono text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="quick-mode" className="text-sm font-medium block">
                Access Mode
              </label>
              <select
                id="quick-mode"
                value={connectMode}
                onChange={(e) => setConnectMode(e.target.value as "attended" | "unattended")}
                className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="attended">Attended (Requires host approval)</option>
                <option value="unattended">Unattended (Requires access secret)</option>
              </select>
            </div>
            {connectMode === "unattended" && (
              <div className="space-y-1.5">
                <label htmlFor="quick-secret" className="text-sm font-medium block">
                  Unattended Access Secret
                </label>
                <input
                  id="quick-secret"
                  type="password"
                  required
                  value={connectSecret}
                  onChange={(e) => setConnectSecret(e.target.value)}
                  placeholder="Default demo PIN: nexus123"
                  className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={sessionBusy}
              onClick={() => setConnectTarget(null)}
              className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:opacity-95 disabled:opacity-50 transition whitespace-nowrap"
            >
              {sessionBusy ? "Creating Session..." : "Launch Remote Session"}
            </button>
          </form>
        </div>
      )}

      {activeTab === "host" && (
        <HostAgentView devices={devices} onRefreshDevices={() => void loadWorkspace()} />
      )}

      {activeTab === "activity" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-tight">
                Security Audit Log
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Immutable session, device registration, and authorization event trail.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadWorkspace()}
              className="h-10 px-4 rounded-xl border border-border bg-card text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-muted transition whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? "animate-spin" : ""}`} />
              <span>Reload Log</span>
            </button>
          </div>

          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            {auditLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No audit events recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {auditLogs.map((log) => {
                  const detailPairs = Object.entries(log.metadata || {})
                    .map(([k, v]) => `${k}: ${String(v)}`)
                    .join(" · ");
                  return (
                    <div
                      key={log.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-surface/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium font-mono">{log.action}</div>
                        <div className="text-xs text-muted-foreground truncate mt-0.5">
                          {detailPairs || "No additional metadata"}
                          {log.ip_address ? ` · ip: ${log.ip_address}` : ""}
                        </div>
                      </div>
                      <div className="text-xs font-mono text-muted-foreground tabular-nums whitespace-nowrap shrink-0">
                        {new Date(log.created_at).toLocaleString()}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <AnimatePresence>
        {showRegisterModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-border bg-card p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold">Register Host Device</h2>
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  aria-label="Close modal"
                  className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-muted"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleCreateDevice} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="new-hostname" className="text-sm font-medium block">
                    Hostname
                  </label>
                  <input
                    id="new-hostname"
                    required
                    value={newDeviceName}
                    onChange={(e) => setNewDeviceName(e.target.value)}
                    placeholder="eng-workstation-02"
                    className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="new-os" className="text-sm font-medium block">
                    Operating System
                  </label>
                  <select
                    id="new-os"
                    value={newDeviceOs}
                    onChange={(e) => setNewDeviceOs(e.target.value as Device["os_platform"])}
                    className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="linux">Linux</option>
                    <option value="windows">Windows</option>
                    <option value="macos">macOS</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-medium text-sm whitespace-nowrap"
                >
                  Create Device & Generate Code
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}

        {unattendedTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-border bg-card p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold truncate">
                  Unattended Policy · {unattendedTarget.name}
                </h2>
                <button
                  type="button"
                  onClick={() => setUnattendedTarget(null)}
                  aria-label="Close modal"
                  className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-muted shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSaveUnattended} className="space-y-4">
                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-border bg-surface cursor-pointer">
                  <span className="text-sm font-medium">Allow unattended connections</span>
                  <input
                    type="checkbox"
                    checked={unattendedEnabled}
                    onChange={(e) => setUnattendedEnabled(e.target.checked)}
                    className="w-5 h-5 accent-primary"
                  />
                </label>
                {unattendedEnabled && (
                  <div className="space-y-1.5">
                    <label htmlFor="policy-secret" className="text-sm font-medium block">
                      Access Secret (min 6 chars)
                    </label>
                    <input
                      id="policy-secret"
                      type="password"
                      minLength={6}
                      value={unattendedSecret}
                      onChange={(e) => setUnattendedSecret(e.target.value)}
                      placeholder={
                        unattendedTarget.unattended_enabled
                          ? "Leave blank to keep existing secret"
                          : "Enter secret PIN or passphrase"
                      }
                      className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-medium text-sm whitespace-nowrap"
                >
                  Save Policy
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}

        {connectTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-border bg-card p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold truncate">
                  Connect to {connectTarget.name}
                </h2>
                <button
                  type="button"
                  onClick={() => setConnectTarget(null)}
                  aria-label="Close modal"
                  className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-muted shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleStartSession} className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConnectMode("attended")}
                    className={`h-11 rounded-xl border text-sm font-medium transition whitespace-nowrap ${
                      connectMode === "attended"
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border hover:bg-muted"
                    }`}
                  >
                    Attended
                  </button>
                  <button
                    type="button"
                    disabled={!connectTarget.unattended_enabled}
                    onClick={() => setConnectMode("unattended")}
                    className={`h-11 rounded-xl border text-sm font-medium disabled:opacity-40 transition whitespace-nowrap ${
                      connectMode === "unattended"
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border hover:bg-muted"
                    }`}
                  >
                    Unattended
                  </button>
                </div>
                {connectMode === "unattended" && (
                  <div className="space-y-1.5">
                    <label htmlFor="connect-secret" className="text-sm font-medium block">
                      Unattended Secret
                    </label>
                    <input
                      id="connect-secret"
                      type="password"
                      required
                      value={connectSecret}
                      onChange={(e) => setConnectSecret(e.target.value)}
                      placeholder="Demo PIN: nexus123"
                      className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  disabled={sessionBusy}
                  className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:opacity-95 disabled:opacity-50 transition whitespace-nowrap"
                >
                  {sessionBusy ? "Establishing Session..." : "Start WebRTC Session"}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Clipboard,
  FileUp,
  Keyboard,
  Maximize2,
  PhoneOff,
  ShieldAlert,
  Wifi,
  X,
} from "lucide-react";
import { api, getStoredToken, readCachedSessionPayload } from "@/lib/api";
import type { Device, StreamStats } from "@/lib/types";
import { type FileOfferProgress, RemoteWebRTCController } from "@/lib/webrtc";

interface RemoteViewerProps {
  sessionId: string;
}

export function RemoteViewer({ sessionId }: RemoteViewerProps) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const controllerRef = useRef<RemoteWebRTCController | null>(null);
  const virtualInputRef = useRef<HTMLInputElement | null>(null);

  const [status, setStatus] = useState("Initializing...");
  const [error, setError] = useState<string | null>(null);
  const [deviceName, setDeviceName] = useState("Remote Workstation");
  const [awaitingConsentDevice, setAwaitingConsentDevice] = useState<Device | null>(null);
  const [stats, setStats] = useState<StreamStats>({
    rttMs: null,
    bitrateKbps: null,
    fps: null,
    resolution: "—",
    candidateType: "unknown",
  });
  const [clipboardText, setClipboardText] = useState("");
  const [showDrawer, setShowDrawer] = useState(false);
  const [transfers, setTransfers] = useState<FileOfferProgress[]>([]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/");
      return;
    }

    let active = true;

    async function init() {
      try {
        const sessionPayload =
          readCachedSessionPayload(sessionId) ?? (await api.getSession(sessionId));

        if (!active) return;
        setDeviceName(sessionPayload.device.name);

        const ctrl = new RemoteWebRTCController(
          sessionId,
          sessionPayload.device,
          sessionPayload.session.access_mode,
          sessionPayload.ice_servers,
          {
            onStatusChange: (s) => setStatus(s),
            onRemoteStream: (stream) => {
              setAwaitingConsentDevice(null);
              if (videoRef.current) {
                videoRef.current.srcObject = stream;
              }
            },
            onClipboardReceived: (text) => setClipboardText(text),
            onStats: (next) => setStats(next),
            onFileProgress: (progress) => {
              setTransfers((prev) => {
                const idx = prev.findIndex((p) => p.transferId === progress.transferId);
                if (idx === -1) return [progress, ...prev];
                const copy = [...prev];
                copy[idx] = progress;
                return copy;
              });
            },
            onAwaitingConsent: (device) => setAwaitingConsentDevice(device),
            onError: (msg) => {
              setAwaitingConsentDevice(null);
              setError(msg);
            },
          }
        );

        controllerRef.current = ctrl;
        await ctrl.connect();
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to initialize session");
        }
      }
    }

    void init();

    return () => {
      active = false;
      controllerRef.current?.disconnect();
    };
  }, [sessionId, router]);

  function getNormalizedCoords(
    clientX: number,
    clientY: number
  ): { xNorm: number; yNorm: number } | null {
    const el = videoRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const xNorm = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const yNorm = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    return { xNorm, yNorm };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLVideoElement>) {
    const coords = getNormalizedCoords(e.clientX, e.clientY);
    if (coords) {
      controllerRef.current?.sendInput({ type: "mouse_move", ...coords });
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLVideoElement>) {
    e.currentTarget.focus();
    const coords = getNormalizedCoords(e.clientX, e.clientY);
    if (coords) {
      controllerRef.current?.sendInput({
        type: "mouse_down",
        button: e.button,
        ...coords,
      });
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLVideoElement>) {
    const coords = getNormalizedCoords(e.clientX, e.clientY);
    if (coords) {
      controllerRef.current?.sendInput({
        type: "mouse_up",
        button: e.button,
        ...coords,
      });
    }
  }

  function handleWheel(e: React.WheelEvent<HTMLVideoElement>) {
    controllerRef.current?.sendInput({
      type: "mouse_wheel",
      deltaX: Math.round(e.deltaX),
      deltaY: Math.round(e.deltaY),
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLVideoElement>) {
    e.preventDefault();
    controllerRef.current?.sendInput({
      type: "key_down",
      code: e.code,
      key: e.key,
      ctrl: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
      meta: e.metaKey,
    });
  }

  function handleKeyUp(e: React.KeyboardEvent<HTMLVideoElement>) {
    e.preventDefault();
    controllerRef.current?.sendInput({
      type: "key_up",
      code: e.code,
      key: e.key,
      ctrl: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
      meta: e.metaKey,
    });
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !controllerRef.current) return;
    try {
      await controllerRef.current.sendFile(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : "File transfer failed");
    } finally {
      e.target.value = "";
    }
  }

  function toggleFullscreen() {
    if (!stageRef.current) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void stageRef.current.requestFullscreen();
    }
  }

  return (
    <div ref={stageRef} className="h-dvh flex flex-col bg-black text-white select-none">
      {/* Top Telemetry & Action Bar */}
      <header className="h-14 px-3 sm:px-4 bg-card border-b border-border text-foreground flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              controllerRef.current?.disconnect();
              router.push("/");
            }}
            aria-label="Back to devices"
            className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-muted shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="text-sm font-semibold font-display truncate">{deviceName}</div>
            <div className="text-xs text-muted-foreground truncate">{status}</div>
          </div>
        </div>

        {/* Live WebRTC Stream Telemetry */}
        <div className="hidden md:flex items-center gap-3 text-xs font-mono text-muted-foreground tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <Wifi className="w-3.5 h-3.5 text-success" />
            {stats.candidateType}
          </span>
          <span aria-hidden="true">·</span>
          <span>{stats.resolution}</span>
          <span aria-hidden="true">·</span>
          <span>{stats.fps !== null ? `${stats.fps} FPS` : "— FPS"}</span>
          <span aria-hidden="true">·</span>
          <span>{stats.rttMs !== null ? `${stats.rttMs} ms` : "— ms"}</span>
          <span aria-hidden="true">·</span>
          <span>{stats.bitrateKbps !== null ? `${stats.bitrateKbps} kbps` : "— kbps"}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => virtualInputRef.current?.focus()}
            aria-label="Open mobile keyboard"
            className="lg:hidden w-10 h-10 rounded-xl border border-border flex items-center justify-center hover:bg-muted"
          >
            <Keyboard className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Send file"
            className="w-10 h-10 rounded-xl border border-border flex items-center justify-center hover:bg-muted"
          >
            <FileUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowDrawer((v) => !v)}
            aria-label="Clipboard and transfers"
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition ${
              showDrawer
                ? "border-primary bg-primary/15 text-primary"
                : "border-border hover:bg-muted"
            }`}
          >
            <Clipboard className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
            className="hidden sm:flex w-10 h-10 rounded-xl border border-border items-center justify-center hover:bg-muted"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              controllerRef.current?.disconnect();
              router.push("/");
            }}
            className="h-10 px-3.5 rounded-xl bg-destructive text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <PhoneOff className="w-4 h-4" />
            <span className="hidden sm:inline">End Session</span>
          </button>
        </div>
      </header>

      {error && (
        <div className="px-4 py-2.5 bg-destructive/20 border-b border-destructive/40 text-xs text-red-200 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="p-1 hover:bg-white/10 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Video Stage + Side Drawer */}
      <div className="flex-1 min-h-0 flex relative">
        <div className="flex-1 min-w-0 flex items-center justify-center bg-black relative">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            tabIndex={0}
            onContextMenu={(e) => e.preventDefault()}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onWheel={handleWheel}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            className="max-w-full max-h-full w-full h-full object-contain outline-none cursor-crosshair touch-none"
          />

          {/* Attended Consent Overlay (when no external Host Agent tab has approved yet) */}
          {awaitingConsentDevice && (
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-md rounded-2xl border border-border bg-card text-foreground p-6 space-y-4 shadow-2xl">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-semibold">
                      Attended Host Consent Required
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {awaitingConsentDevice.name} ({awaitingConsentDevice.device_code})
                    </p>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Waiting for an active Browser Host Agent tab to approve, or simulate the remote
                  user&apos;s consent decision below to connect to the virtual WebRTC workstation.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void controllerRef.current?.respondConsent(true)}
                    className="flex-1 h-11 rounded-xl bg-success text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" />
                    Approve on Host
                  </button>
                  <button
                    type="button"
                    onClick={() => void controllerRef.current?.respondConsent(false)}
                    className="h-11 px-4 rounded-xl border border-border text-sm font-medium hover:bg-muted whitespace-nowrap"
                  >
                    Decline
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Hidden input to summon software keyboard on mobile */}
          <input
            ref={virtualInputRef}
            aria-hidden="true"
            onChange={(e) => {
              const val = e.target.value;
              if (val) {
                const ch = val.slice(-1);
                controllerRef.current?.sendInput({
                  type: "key_down",
                  code: ch,
                  key: ch,
                  ctrl: false,
                  alt: false,
                  shift: false,
                  meta: false,
                });
                controllerRef.current?.sendInput({
                  type: "key_up",
                  code: ch,
                  key: ch,
                  ctrl: false,
                  alt: false,
                  shift: false,
                  meta: false,
                });
                e.target.value = "";
              }
            }}
            className="sr-only"
          />
          <input ref={fileInputRef} type="file" onChange={handleFileSelect} className="hidden" />
        </div>

        {showDrawer && (
          <aside className="w-80 max-w-full border-l border-border bg-card text-foreground p-4 flex flex-col gap-5 overflow-y-auto shrink-0">
            <div className="space-y-2.5">
              <div className="text-sm font-semibold font-display">Bidirectional Clipboard</div>
              <textarea
                rows={4}
                value={clipboardText}
                onChange={(e) => setClipboardText(e.target.value)}
                placeholder="Paste text to push to remote host..."
                className="w-full rounded-xl border border-border bg-background p-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
              <button
                type="button"
                onClick={() =>
                  controllerRef.current?.sendInput({ type: "clipboard_set", text: clipboardText })
                }
                className="w-full h-10 rounded-xl bg-primary text-primary-foreground text-xs font-medium whitespace-nowrap"
              >
                Push Clipboard to Host
              </button>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-border">
              <div className="text-sm font-semibold font-display">Special Key Combos</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    controllerRef.current?.sendInput({
                      type: "special_combo",
                      combo: "ctrl_alt_del",
                    })
                  }
                  className="h-9 rounded-lg border border-border text-xs font-medium hover:bg-muted whitespace-nowrap"
                >
                  Ctrl + Alt + Del
                </button>
                <button
                  type="button"
                  onClick={() =>
                    controllerRef.current?.sendInput({ type: "special_combo", combo: "alt_tab" })
                  }
                  className="h-9 rounded-lg border border-border text-xs font-medium hover:bg-muted whitespace-nowrap"
                >
                  Alt + Tab
                </button>
              </div>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-border">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold font-display">File Transfers</div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs text-primary font-medium hover:underline"
                >
                  Upload File
                </button>
              </div>
              {transfers.length === 0 ? (
                <div className="text-xs text-muted-foreground">No active transfers.</div>
              ) : (
                <div className="space-y-2">
                  {transfers.map((t) => (
                    <div
                      key={t.transferId}
                      className="rounded-xl border border-border bg-surface p-2.5 text-xs"
                    >
                      <div className="font-medium truncate">{t.fileName}</div>
                      <div className="text-muted-foreground tabular-nums mt-0.5">
                        {Math.round((t.sentBytes / Math.max(1, t.totalBytes)) * 100)}% · {t.status}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

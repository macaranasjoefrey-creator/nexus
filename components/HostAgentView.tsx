"use client";

import { useEffect, useRef, useState } from "react";
import { Monitor, Radio, ShieldCheck, Square, Check, X } from "lucide-react";
import { api } from "@/lib/api";
import type { Device, SessionRecord } from "@/lib/types";

interface HostAgentViewProps {
  devices: Device[];
  onRefreshDevices: () => void;
}

export function HostAgentView({ devices, onRefreshDevices }: HostAgentViewProps) {
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(devices[0]?.id ?? "");
  const [hosting, setHosting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("Select a registered endpoint to share this browser display as a live WebRTC host.");
  const [pendingSession, setPendingSession] = useState<SessionRecord | null>(null);
  const [activePeerStatus, setActivePeerStatus] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const signalTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const lastSignalIdRef = useRef<number>(0);

  const effectiveDeviceId = selectedDeviceId || devices[0]?.id || "";

  useEffect(() => {
    return () => {
      if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
      if (signalTimerRef.current) clearInterval(signalTimerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      pcRef.current?.close();
    };
  }, []);

  function stopHosting() {
    if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
    if (signalTimerRef.current) clearInterval(signalTimerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    activeSessionIdRef.current = null;
    setHosting(false);
    setPendingSession(null);
    setActivePeerStatus(null);
  }

  async function startHosting() {
    if (!effectiveDeviceId) return;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: false,
      });
      streamRef.current = stream;
      setHosting(true);
      setStatusMsg("Host Agent online. Heartbeating and listening for incoming remote control requests...");

      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        stopHosting();
        setStatusMsg("Screen capture stopped by browser.");
      });

      const pollHeartbeat = async () => {
        try {
          const res = await api.heartbeatDevice(effectiveDeviceId);
          onRefreshDevices();
          if (res.pending_sessions.length > 0 && !activeSessionIdRef.current) {
            setPendingSession(res.pending_sessions[0]);
          }
        } catch {
          // ignore transient error
        }
      };

      await pollHeartbeat();
      heartbeatTimerRef.current = setInterval(() => {
        void pollHeartbeat();
      }, 3000);
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? `Screen share cancelled: ${err.message}` : "Unable to capture display."
      );
    }
  }

  async function handleConsentDecision(accepted: boolean) {
    if (!pendingSession) return;
    const sessionId = pendingSession.id;
    setPendingSession(null);

    await api.sendSignal({
      sessionId,
      sender: "host",
      type: "session_response",
      payload: { accepted },
    });

    if (!accepted) {
      setStatusMsg("Declined incoming session request.");
      return;
    }

    activeSessionIdRef.current = sessionId;
    lastSignalIdRef.current = 0;
    setActivePeerStatus("Waiting for controller WebRTC offer...");

    const iceServers = await api.getIceServers();
    const pc = new RTCPeerConnection({ iceServers });
    pcRef.current = pc;

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        pc.addTrack(track, streamRef.current);
      }
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        void api.sendSignal({
          sessionId,
          sender: "host",
          type: "ice_candidate",
          payload: { candidate: ev.candidate.toJSON() },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      setActivePeerStatus(`WebRTC peer: ${pc.connectionState}`);
    };

    signalTimerRef.current = setInterval(async () => {
      try {
        const { session, messages } = await api.pollSignals(
          sessionId,
          lastSignalIdRef.current,
          "host"
        );
        if (session.status === "ended") {
          setActivePeerStatus("Controller disconnected.");
          if (signalTimerRef.current) clearInterval(signalTimerRef.current);
          pc.close();
          activeSessionIdRef.current = null;
          return;
        }
        for (const msg of messages) {
          lastSignalIdRef.current = Math.max(lastSignalIdRef.current, msg.id);
          if (msg.type === "offer" && typeof msg.payload.sdp === "string") {
            await pc.setRemoteDescription({ type: "offer", sdp: msg.payload.sdp });
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (answer.sdp) {
              await api.sendSignal({
                sessionId,
                sender: "host",
                type: "answer",
                payload: { sdp: answer.sdp },
              });
            }
          } else if (
            msg.type === "ice_candidate" &&
            msg.payload.candidate &&
            typeof msg.payload.candidate === "object"
          ) {
            await pc.addIceCandidate(msg.payload.candidate as RTCIceCandidateInit);
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, 800);
  }

  const selectedDevice = devices.find((d) => d.id === effectiveDeviceId);

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          Browser Host Agent
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Broadcast this browser display or window over WebRTC so another NexusDesk tab or device can view it via live signaling.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 space-y-5">
        <div className="space-y-2">
          <label htmlFor="host-device-select" className="text-sm font-medium block">
            Endpoint Identity
          </label>
          <select
            id="host-device-select"
            disabled={hosting || devices.length === 0}
            value={effectiveDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="w-full h-11 rounded-xl border border-border bg-background px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.device_code})
              </option>
            ))}
          </select>
        </div>

        {selectedDevice && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Monitor className="w-3.5 h-3.5 text-primary" />
            <span className="font-mono tabular-nums">{selectedDevice.device_code}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{selectedDevice.os_platform}</span>
            <span aria-hidden="true">·</span>
            <span>{selectedDevice.architecture}</span>
          </div>
        )}

        <div className="rounded-xl bg-surface border border-border p-4 text-sm text-muted-foreground space-y-1">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <Radio className={`w-4 h-4 ${hosting ? "text-success" : "text-muted-foreground"}`} />
            <span>{hosting ? "Host Stream Active" : "Agent Standby"}</span>
          </div>
          <p className="text-xs leading-relaxed">{statusMsg}</p>
          {activePeerStatus && (
            <p className="text-xs font-mono text-primary pt-1">{activePeerStatus}</p>
          )}
        </div>

        {pendingSession && (
          <div className="rounded-xl border border-primary/40 bg-primary/10 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck className="w-4 h-4 text-primary" />
              <span>Incoming Attended Session Request</span>
            </div>
            <p className="text-xs text-muted-foreground">
              An operator requested screen viewing access for{" "}
              <strong className="text-foreground">{selectedDevice?.name}</strong>.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleConsentDecision(true)}
                className="h-10 px-4 rounded-xl bg-success text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                Approve Access
              </button>
              <button
                type="button"
                onClick={() => void handleConsentDecision(false)}
                className="h-10 px-4 rounded-xl border border-border bg-card text-foreground text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                Decline
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-3">
          {!hosting ? (
            <button
              type="button"
              disabled={!effectiveDeviceId}
              onClick={() => void startHosting()}
              className="h-11 px-5 rounded-xl bg-primary text-primary-foreground text-sm font-medium inline-flex items-center gap-2 hover:opacity-95 disabled:opacity-50 transition whitespace-nowrap shrink-0"
            >
              <Radio className="w-4 h-4" />
              Share Screen as Host
            </button>
          ) : (
            <button
              type="button"
              onClick={stopHosting}
              className="h-11 px-5 rounded-xl bg-destructive text-white text-sm font-medium inline-flex items-center gap-2 hover:opacity-95 transition whitespace-nowrap shrink-0"
            >
              <Square className="w-4 h-4" />
              Stop Host Agent
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

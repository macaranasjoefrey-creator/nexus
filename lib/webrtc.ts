import { api } from "./api";
import type { Device, IceServer, StreamStats } from "./types";

export type InputMessage =
  | { type: "mouse_move"; xNorm: number; yNorm: number }
  | { type: "mouse_down"; button: number; xNorm: number; yNorm: number }
  | { type: "mouse_up"; button: number; xNorm: number; yNorm: number }
  | { type: "mouse_wheel"; deltaX: number; deltaY: number }
  | {
      type: "key_down";
      code: string;
      key: string;
      ctrl: boolean;
      alt: boolean;
      shift: boolean;
      meta: boolean;
    }
  | {
      type: "key_up";
      code: string;
      key: string;
      ctrl: boolean;
      alt: boolean;
      shift: boolean;
      meta: boolean;
    }
  | { type: "clipboard_set"; text: string }
  | { type: "special_combo"; combo: "ctrl_alt_del" | "alt_tab" | "meta" };

export interface FileOfferProgress {
  transferId: string;
  fileName: string;
  totalBytes: number;
  sentBytes: number;
  status: "sending" | "completed" | "failed";
}

interface RemoteControllerCallbacks {
  onStatusChange: (status: string) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onClipboardReceived: (text: string) => void;
  onStats: (stats: StreamStats) => void;
  onFileProgress: (progress: FileOfferProgress) => void;
  onAwaitingConsent?: (device: Device) => void;
  onError: (message: string) => void;
}

class VirtualWorkstationHost {
  private pc: RTCPeerConnection | null = null;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stream: MediaStream;
  private rafTimer: ReturnType<typeof setInterval> | null = null;
  private controlDc: RTCDataChannel | null = null;

  private cursorX = 640;
  private cursorY = 360;
  private activeWindow: "terminal" | "notes" | "files" = "terminal";
  private terminalLines: string[] = [];
  private commandBuffer = "";
  private notesBuffer = "NexusDesk Remote Session Notes\n- Low-latency WebRTC DataChannel active\n- Try typing or dragging files here.";
  private receivedFiles: { name: string; bytes: number; sha256: string; time: string }[] = [];
  private incomingTransfer: {
    transferId: string;
    fileName: string;
    totalBytes: number;
    chunks: Uint8Array[];
    receivedBytes: number;
  } | null = null;
  private toastText = "";
  private toastUntil = 0;

  constructor(private readonly device: Device) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = 1280;
    this.canvas.height = 720;
    const context = this.canvas.getContext("2d");
    if (!context) {
      throw new Error("2D canvas unavailable for virtual host");
    }
    this.ctx = context;

    this.terminalLines = [
      `NexusDesk Agent v${device.agent_version} (${device.os_platform}/${device.architecture})`,
      `Host: ${device.name} · Code: ${device.device_code}`,
      `WebRTC MediaStream + DataChannel ready. Type 'help' for commands.`,
      "",
    ];

    this.renderFrame();
    this.stream = this.canvas.captureStream(30);
    this.rafTimer = setInterval(() => this.renderFrame(), 33);
  }

  async attachToController(controllerPc: RTCPeerConnection): Promise<void> {
    this.pc = new RTCPeerConnection({ iceServers: [] });

    for (const track of this.stream.getTracks()) {
      this.pc.addTrack(track, this.stream);
    }

    this.pc.ondatachannel = (ev) => {
      const ch = ev.channel;
      if (ch.label === "control") {
        this.controlDc = ch;
        ch.onmessage = (msgEv) => this.handleControlMessage(String(msgEv.data));
      } else if (ch.label === "file_transfer") {
        ch.binaryType = "arraybuffer";
        ch.onmessage = (msgEv) => void this.handleFileMessage(msgEv.data);
      }
    };

    this.pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        void controllerPc.addIceCandidate(ev.candidate).catch(() => {});
      }
    };

    controllerPc.onicecandidate = (ev) => {
      if (ev.candidate && this.pc) {
        void this.pc.addIceCandidate(ev.candidate).catch(() => {});
      }
    };

    const offer = await controllerPc.createOffer();
    await controllerPc.setLocalDescription(offer);
    await this.pc.setRemoteDescription(offer);

    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await controllerPc.setRemoteDescription(answer);
  }

  private showToast(msg: string) {
    this.toastText = msg;
    this.toastUntil = Date.now() + 3000;
  }

  private handleControlMessage(raw: string) {
    try {
      const msg = JSON.parse(raw) as InputMessage;
      switch (msg.type) {
        case "mouse_move": {
          this.cursorX = Math.round(msg.xNorm * 1280);
          this.cursorY = Math.round(msg.yNorm * 720);
          break;
        }
        case "mouse_down": {
          this.cursorX = Math.round(msg.xNorm * 1280);
          this.cursorY = Math.round(msg.yNorm * 720);
          // Dock buttons along bottom (y: 644..696)
          if (this.cursorY >= 640 && this.cursorY <= 704) {
            if (this.cursorX >= 470 && this.cursorX <= 575) this.activeWindow = "terminal";
            else if (this.cursorX >= 588 && this.cursorX <= 692) this.activeWindow = "notes";
            else if (this.cursorX >= 705 && this.cursorX <= 810) this.activeWindow = "files";
          }
          // Window tabs inside top bar of window
          if (this.cursorY >= 86 && this.cursorY <= 126) {
            if (this.cursorX >= 140 && this.cursorX <= 280) this.activeWindow = "terminal";
            else if (this.cursorX >= 285 && this.cursorX <= 415) this.activeWindow = "notes";
            else if (this.cursorX >= 420 && this.cursorX <= 560) this.activeWindow = "files";
          }
          break;
        }
        case "key_down": {
          this.handleKey(msg.key, msg.ctrl);
          break;
        }
        case "clipboard_set": {
          if (this.activeWindow === "notes") {
            this.notesBuffer += (this.notesBuffer.endsWith("\n") ? "" : "\n") + msg.text;
          } else {
            this.commandBuffer += msg.text.replace(/\n/g, " ");
          }
          this.showToast(`Clipboard received (${msg.text.length} chars)`);
          this.controlDc?.send(
            JSON.stringify({
              type: "clipboard_sync",
              text: `Synced from ${this.device.name}: ${msg.text}`,
            })
          );
          break;
        }
        case "special_combo": {
          if (msg.combo === "alt_tab") {
            const order: ("terminal" | "notes" | "files")[] = ["terminal", "notes", "files"];
            const next = order[(order.indexOf(this.activeWindow) + 1) % order.length];
            this.activeWindow = next;
            this.showToast(`Switched window: ${next}`);
          } else if (msg.combo === "ctrl_alt_del") {
            this.showToast("Secure Attention Sequence (Ctrl+Alt+Del) dispatched");
          } else {
            this.showToast("Super / Meta key dispatched");
          }
          break;
        }
      }
    } catch {
      // ignore invalid input
    }
  }

  private handleKey(key: string, ctrl: boolean) {
    if (ctrl && key.toLowerCase() === "l" && this.activeWindow === "terminal") {
      this.terminalLines = [];
      return;
    }

    if (this.activeWindow === "notes") {
      if (key === "Backspace") {
        this.notesBuffer = this.notesBuffer.slice(0, -1);
      } else if (key === "Enter") {
        this.notesBuffer += "\n";
      } else if (key.length === 1) {
        this.notesBuffer += key;
      }
      return;
    }

    if (key === "Backspace") {
      this.commandBuffer = this.commandBuffer.slice(0, -1);
    } else if (key === "Enter") {
      const cmd = this.commandBuffer.trim();
      this.terminalLines.push(`operator@${this.device.name}:~$ ${cmd}`);
      this.executeTerminalCommand(cmd);
      this.commandBuffer = "";
      if (this.terminalLines.length > 16) {
        this.terminalLines = this.terminalLines.slice(-16);
      }
    } else if (key.length === 1) {
      this.commandBuffer += key;
    }
  }

  private executeTerminalCommand(cmd: string) {
    switch (cmd) {
      case "":
        break;
      case "help":
        this.terminalLines.push("Available commands: help, uname -a, whoami, uptime, ls, date, clear");
        break;
      case "uname -a":
        this.terminalLines.push(
          `${this.device.os_platform} ${this.device.name} 6.8.0-nexus #1 SMP ${this.device.architecture}`
        );
        break;
      case "whoami":
        this.terminalLines.push("operator (remote-webrtc-session)");
        break;
      case "uptime":
        this.terminalLines.push("up 14 days, 06:42, 1 user, load average: 0.18, 0.21, 0.19");
        break;
      case "date":
        this.terminalLines.push(new Date().toUTCString());
        break;
      case "ls":
        this.terminalLines.push(
          `Desktop/  Documents/  Downloads/  (${this.receivedFiles.length} transferred files)`
        );
        break;
      case "clear":
        this.terminalLines = [];
        break;
      default:
        this.terminalLines.push(`zsh: command executed -> ${cmd}`);
        break;
    }
  }

  private async handleFileMessage(data: string | ArrayBuffer) {
    if (typeof data === "string") {
      const parsed = JSON.parse(data) as {
        type: string;
        transferId: string;
        fileName?: string;
        totalBytes?: number;
        sha256?: string;
      };
      if (parsed.type === "file_meta" && parsed.fileName) {
        this.incomingTransfer = {
          transferId: parsed.transferId,
          fileName: parsed.fileName,
          totalBytes: parsed.totalBytes ?? 0,
          chunks: [],
          receivedBytes: 0,
        };
      } else if (parsed.type === "file_end" && this.incomingTransfer) {
        const merged = new Uint8Array(this.incomingTransfer.receivedBytes);
        let offset = 0;
        for (const chunk of this.incomingTransfer.chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        const hashBuf = await crypto.subtle.digest("SHA-256", merged.buffer);
        const actualSha = Array.from(new Uint8Array(hashBuf))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        const verified = actualSha === parsed.sha256;
        this.receivedFiles.unshift({
          name: this.incomingTransfer.fileName,
          bytes: merged.byteLength,
          sha256: `${actualSha.slice(0, 12)}... (${verified ? "SHA-256 OK" : "MISMATCH"})`,
          time: new Date().toLocaleTimeString(),
        });
        this.activeWindow = "files";
        this.showToast(`Received ${this.incomingTransfer.fileName}`);
        this.incomingTransfer = null;
      }
      return;
    }

    if (this.incomingTransfer && data instanceof ArrayBuffer) {
      const u8 = new Uint8Array(data);
      this.incomingTransfer.chunks.push(u8);
      this.incomingTransfer.receivedBytes += u8.byteLength;
    }
  }

  private renderFrame() {
    const ctx = this.ctx;
    // Desktop wallpaper gradient
    const grad = ctx.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, "#0b1220");
    grad.addColorStop(1, "#111c33");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 720);

    // Subtle technical grid
    ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= 1280; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 720);
      ctx.stroke();
    }
    for (let y = 0; y <= 720; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1280, y);
      ctx.stroke();
    }

    // Remote OS Top Bar
    ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
    ctx.fillRect(0, 0, 1280, 40);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText(`${this.device.name} · ${this.device.os_platform.toUpperCase()}`, 20, 25);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "13px monospace";
    ctx.fillText(new Date().toLocaleTimeString(), 1160, 25);

    // Main Workspace Window
    const winX = 110;
    const winY = 74;
    const winW = 1060;
    const winH = 536;
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(winX, winY, winW, winH, 14);
    ctx.fill();
    ctx.stroke();

    // Window Title / Tabs Bar
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.roundRect(winX, winY, winW, 46, [14, 14, 0, 0]);
    ctx.fill();

    const tabs: { id: "terminal" | "notes" | "files"; label: string; x: number }[] = [
      { id: "terminal", label: "Terminal", x: 140 },
      { id: "notes", label: "Scratchpad", x: 285 },
      { id: "files", label: `File Inbox (${this.receivedFiles.length})`, x: 420 },
    ];
    for (const tab of tabs) {
      const active = this.activeWindow === tab.id;
      ctx.fillStyle = active ? "#2563eb" : "#334155";
      ctx.beginPath();
      ctx.roundRect(tab.x, 86, 130, 28, 8);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "500 13px system-ui, sans-serif";
      ctx.fillText(tab.label, tab.x + 14, 104);
    }

    // Window Body
    if (this.activeWindow === "terminal") {
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "15px monospace";
      let y = 160;
      for (const line of this.terminalLines) {
        ctx.fillText(line.slice(0, 95), 140, y);
        y += 26;
      }
      ctx.fillStyle = "#60a5fa";
      const cursorBlink = Math.floor(Date.now() / 500) % 2 === 0 ? "_" : "";
      ctx.fillText(`operator@${this.device.name}:~$ ${this.commandBuffer}${cursorBlink}`, 140, y);
    } else if (this.activeWindow === "notes") {
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "16px system-ui, sans-serif";
      const lines = this.notesBuffer.split("\n").slice(-16);
      let y = 162;
      for (const line of lines) {
        ctx.fillText(line.slice(0, 90), 140, y);
        y += 28;
      }
    } else {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "14px system-ui, sans-serif";
      if (this.receivedFiles.length === 0) {
        ctx.fillText("No files received yet. Use the upload button in the viewer bar to transfer a file over WebRTC DataChannel.", 140, 170);
      } else {
        let y = 165;
        for (const f of this.receivedFiles.slice(0, 10)) {
          ctx.fillStyle = "#f8fafc";
          ctx.fillText(`${f.name} (${f.bytes} bytes)`, 140, y);
          ctx.fillStyle = "#4ade80";
          ctx.fillText(f.sha256, 560, y);
          ctx.fillStyle = "#94a3b8";
          ctx.fillText(f.time, 880, y);
          y += 32;
        }
      }
    }

    // Bottom Dock
    ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
    ctx.strokeStyle = "#334155";
    ctx.beginPath();
    ctx.roundRect(450, 636, 380, 62, 16);
    ctx.fill();
    ctx.stroke();

    const dockItems = [
      { id: "terminal", label: "Terminal", x: 470 },
      { id: "notes", label: "Notes", x: 588 },
      { id: "files", label: "Files", x: 705 },
    ] as const;

    for (const item of dockItems) {
      const active = this.activeWindow === item.id;
      ctx.fillStyle = active ? "#2563eb" : "#1e293b";
      ctx.beginPath();
      ctx.roundRect(item.x, 646, 105, 42, 10);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "500 13px system-ui, sans-serif";
      ctx.fillText(item.label, item.x + 22, 672);
    }

    // Toast notification
    if (Date.now() < this.toastUntil && this.toastText) {
      ctx.fillStyle = "rgba(37, 99, 235, 0.95)";
      ctx.beginPath();
      ctx.roundRect(900, 56, 350, 38, 10);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "500 13px system-ui, sans-serif";
      ctx.fillText(this.toastText.slice(0, 44), 916, 80);
    }

    // Remote OS Cursor
    ctx.save();
    ctx.translate(this.cursorX, this.cursorY);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 20);
    ctx.lineTo(6, 15);
    ctx.lineTo(13, 15);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  destroy() {
    if (this.rafTimer) clearInterval(this.rafTimer);
    this.stream.getTracks().forEach((t) => t.stop());
    this.controlDc?.close();
    this.pc?.close();
  }
}

export class RemoteWebRTCController {
  private pc: RTCPeerConnection | null = null;
  private controlChannel: RTCDataChannel | null = null;
  private fileChannel: RTCDataChannel | null = null;
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private signalTimer: ReturnType<typeof setInterval> | null = null;
  private virtualHost: VirtualWorkstationHost | null = null;
  private lastSignalId = 0;
  private prevBytesReceived = 0;
  private prevStatsTimestamp = 0;
  private destroyed = false;
  private externalHostMode = false;

  constructor(
    private readonly sessionId: string,
    private readonly device: Device,
    private readonly accessMode: "attended" | "unattended",
    private readonly iceServers: IceServer[],
    private readonly callbacks: RemoteControllerCallbacks
  ) {}

  async connect(): Promise<void> {
    this.callbacks.onStatusChange("Signaling...");

    // Check if an external browser host responds via /api/v1/signaling
    this.signalTimer = setInterval(() => {
      void this.pollRemoteSignals();
    }, 800);

    if (this.accessMode === "attended") {
      this.callbacks.onStatusChange("Awaiting host acceptance...");
      this.callbacks.onAwaitingConsent?.(this.device);
      return;
    }

    await this.acceptAndEstablishVirtualOrRemote();
  }

  async respondConsent(accepted: boolean): Promise<void> {
    if (!accepted) {
      await api.updateSession(this.sessionId, { status: "rejected" }).catch(() => {});
      this.callbacks.onStatusChange("Rejected");
      this.callbacks.onError("Host declined the remote session request.");
      return;
    }
    await api.updateSession(this.sessionId, { status: "active" }).catch(() => {});
    await this.acceptAndEstablishVirtualOrRemote();
  }

  private async acceptAndEstablishVirtualOrRemote(): Promise<void> {
    if (this.destroyed || this.externalHostMode) return;
    this.callbacks.onStatusChange("Negotiating WebRTC...");
    await this.startPeerConnection(true);
  }

  private async pollRemoteSignals(): Promise<void> {
    if (this.destroyed) return;
    try {
      const { session, messages } = await api.pollSignals(
        this.sessionId,
        this.lastSignalId,
        "controller"
      );
      if (session.status === "rejected") {
        this.callbacks.onStatusChange("Rejected");
        this.callbacks.onError("Remote host declined the connection.");
        this.disconnect();
        return;
      }
      if (session.status === "ended") {
        this.callbacks.onStatusChange("Ended");
        this.disconnect();
        return;
      }

      for (const msg of messages) {
        this.lastSignalId = Math.max(this.lastSignalId, msg.id);
        if (msg.type === "session_response") {
          const accepted = Boolean(msg.payload.accepted);
          if (accepted && !this.externalHostMode) {
            this.externalHostMode = true;
            this.virtualHost?.destroy();
            this.virtualHost = null;
            this.pc?.close();
            this.callbacks.onStatusChange("Negotiating peer WebRTC...");
            await this.startPeerConnection(false);
          }
        } else if (msg.type === "answer" && this.pc && typeof msg.payload.sdp === "string") {
          await this.pc.setRemoteDescription({ type: "answer", sdp: msg.payload.sdp });
        } else if (
          msg.type === "ice_candidate" &&
          this.pc &&
          msg.payload.candidate &&
          typeof msg.payload.candidate === "object"
        ) {
          await this.pc.addIceCandidate(msg.payload.candidate as RTCIceCandidateInit);
        }
      }
    } catch {
      // ignore transient poll errors
    }
  }

  private async startPeerConnection(useVirtualHost: boolean): Promise<void> {
    this.pc = new RTCPeerConnection({
      iceServers: useVirtualHost ? [] : this.iceServers,
      iceCandidatePoolSize: 4,
    });

    this.pc.addTransceiver("video", { direction: "recvonly" });
    this.pc.addTransceiver("audio", { direction: "recvonly" });

    this.controlChannel = this.pc.createDataChannel("control", { ordered: true });
    this.controlChannel.onmessage = (ev) => {
      try {
        const payload = JSON.parse(String(ev.data)) as { type?: string; text?: string };
        if (payload.type === "clipboard_sync" && typeof payload.text === "string") {
          this.callbacks.onClipboardReceived(payload.text);
        }
      } catch {
        // ignore malformed control messages
      }
    };

    this.fileChannel = this.pc.createDataChannel("file_transfer", { ordered: true });
    this.fileChannel.binaryType = "arraybuffer";

    this.pc.ontrack = (ev) => {
      const stream = ev.streams[0] || new MediaStream([ev.track]);
      this.callbacks.onRemoteStream(stream);
      this.callbacks.onStatusChange("Connected");
    };

    this.pc.onconnectionstatechange = () => {
      const state = this.pc?.connectionState;
      if (state === "connected") {
        this.callbacks.onStatusChange("Connected");
      } else if (state === "disconnected" || state === "failed") {
        this.callbacks.onStatusChange("Reconnecting...");
      }
    };

    if (useVirtualHost) {
      this.virtualHost = new VirtualWorkstationHost(this.device);
      await this.virtualHost.attachToController(this.pc);
    } else {
      this.pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void api.sendSignal({
            sessionId: this.sessionId,
            sender: "controller",
            type: "ice_candidate",
            payload: { candidate: ev.candidate.toJSON() },
          });
        }
      };

      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      if (offer.sdp) {
        await api.sendSignal({
          sessionId: this.sessionId,
          sender: "controller",
          type: "offer",
          payload: { sdp: offer.sdp },
        });
      }
    }

    if (this.statsTimer) clearInterval(this.statsTimer);
    this.statsTimer = setInterval(() => {
      void this.collectStats();
    }, 1500);
  }

  private async collectStats(): Promise<void> {
    if (!this.pc) return;
    const report = await this.pc.getStats();
    let rttMs: number | null = null;
    let fps: number | null = null;
    let resolution = "1280x720";
    let bitrateKbps: number | null = null;
    let candidateType: StreamStats["candidateType"] = this.virtualHost
      ? "local-loopback"
      : "unknown";
    let activePairId: string | null = null;

    report.forEach((stat) => {
      if (stat.type === "transport" && "selectedCandidatePairId" in stat) {
        activePairId = (stat as { selectedCandidatePairId?: string }).selectedCandidatePairId ?? null;
      }
      if (stat.type === "inbound-rtp" && "kind" in stat && stat.kind === "video") {
        const video = stat as RTCInboundRtpStreamStats & {
          frameWidth?: number;
          frameHeight?: number;
          framesPerSecond?: number;
          bytesReceived?: number;
        };
        if (video.frameWidth && video.frameHeight) {
          resolution = `${video.frameWidth}x${video.frameHeight}`;
        }
        if (typeof video.framesPerSecond === "number") {
          fps = Math.round(video.framesPerSecond);
        }
        if (typeof video.bytesReceived === "number") {
          const now = stat.timestamp;
          if (this.prevStatsTimestamp > 0 && now > this.prevStatsTimestamp) {
            const deltaBytes = video.bytesReceived - this.prevBytesReceived;
            const deltaSec = (now - this.prevStatsTimestamp) / 1000;
            bitrateKbps = Math.max(0, Math.round((deltaBytes * 8) / deltaSec / 1000));
          }
          this.prevBytesReceived = video.bytesReceived;
          this.prevStatsTimestamp = now;
        }
      }
    });

    if (activePairId) {
      const pair = report.get(activePairId) as RTCIceCandidatePairStats | undefined;
      if (pair) {
        if (typeof pair.currentRoundTripTime === "number") {
          rttMs = Math.round(pair.currentRoundTripTime * 1000);
        }
        const localCand = pair.localCandidateId
          ? (report.get(pair.localCandidateId) as { candidateType?: string } | undefined)
          : undefined;
        if (!this.virtualHost) {
          if (localCand?.candidateType === "relay") candidateType = "turn-relay";
          else if (localCand?.candidateType) candidateType = "direct-p2p";
        }
      }
    }

    this.callbacks.onStats({ rttMs, bitrateKbps, fps, resolution, candidateType });
  }

  sendInput(msg: InputMessage): void {
    if (this.controlChannel?.readyState === "open") {
      this.controlChannel.send(JSON.stringify(msg));
    }
  }

  async sendFile(file: File): Promise<void> {
    if (!this.fileChannel || this.fileChannel.readyState !== "open") {
      throw new Error("File transfer channel is not connected yet");
    }
    const transferId = crypto.randomUUID();
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    const sha256 = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    this.fileChannel.send(
      JSON.stringify({
        type: "file_meta",
        transferId,
        fileName: file.name,
        totalBytes: buffer.byteLength,
        sha256,
      })
    );

    const chunkSize = 32 * 1024;
    let offset = 0;
    while (offset < buffer.byteLength) {
      if (this.fileChannel.bufferedAmount > 1024 * 1024) {
        await new Promise((r) => setTimeout(r, 25));
      }
      const slice = buffer.slice(offset, offset + chunkSize);
      this.fileChannel.send(slice);
      offset += slice.byteLength;
      this.callbacks.onFileProgress({
        transferId,
        fileName: file.name,
        totalBytes: buffer.byteLength,
        sentBytes: offset,
        status: offset >= buffer.byteLength ? "completed" : "sending",
      });
    }

    if (buffer.byteLength === 0) {
      this.callbacks.onFileProgress({
        transferId,
        fileName: file.name,
        totalBytes: 0,
        sentBytes: 0,
        status: "completed",
      });
    }

    this.fileChannel.send(JSON.stringify({ type: "file_end", transferId, sha256 }));
  }

  disconnect(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.statsTimer) clearInterval(this.statsTimer);
    if (this.signalTimer) clearInterval(this.signalTimer);
    void api.updateSession(this.sessionId, {
      status: "ended",
      transport_type: this.virtualHost ? "local-loopback" : "direct-p2p",
    }).catch(() => {});
    this.virtualHost?.destroy();
    this.controlChannel?.close();
    this.fileChannel?.close();
    this.pc?.close();
  }
}

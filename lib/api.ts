import type {
  AuditLog,
  AuthResponse,
  CreateSessionResponse,
  Device,
  IceServer,
  PublicUser,
  SessionRecord,
  SignalMessage,
  SignalMessageType,
} from "./types";

const TOKEN_STORAGE_KEY = "nexusdesk_jwt";
const SESSION_STORAGE_KEY_PREFIX = "nexusdesk_session_";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function cacheSessionPayload(payload: CreateSessionResponse): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(
    `${SESSION_STORAGE_KEY_PREFIX}${payload.session.id}`,
    JSON.stringify(payload)
  );
}

export function readCachedSessionPayload(sessionId: string): CreateSessionResponse | null {
  if (typeof window === "undefined") return null;
  const raw = window.sessionStorage.getItem(`${SESSION_STORAGE_KEY_PREFIX}${sessionId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CreateSessionResponse;
  } catch {
    return null;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // keep fallback message
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  register(email: string, displayName: string, password: string): Promise<AuthResponse> {
    return request<AuthResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, display_name: displayName, password }),
    });
  },

  login(email: string, password: string): Promise<AuthResponse> {
    return request<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  me(): Promise<PublicUser> {
    return request<PublicUser>("/api/v1/auth/me");
  },

  listDevices(): Promise<Device[]> {
    return request<Device[]>("/api/v1/devices");
  },

  registerDevice(
    name: string,
    osPlatform: Device["os_platform"],
    architecture?: string
  ): Promise<Device> {
    return request<Device>("/api/v1/devices/register", {
      method: "POST",
      body: JSON.stringify({ name, os_platform: osPlatform, architecture }),
    });
  },

  heartbeatDevice(deviceId: string): Promise<{ device: Device; pending_sessions: SessionRecord[] }> {
    return request<{ device: Device; pending_sessions: SessionRecord[] }>(
      `/api/v1/devices/${deviceId}/heartbeat`,
      { method: "POST" }
    );
  },

  updateUnattended(deviceId: string, enabled: boolean, secret?: string): Promise<Device> {
    return request<Device>(`/api/v1/devices/${deviceId}/unattended`, {
      method: "PATCH",
      body: JSON.stringify({ enabled, secret: secret || null }),
    });
  },

  deleteDevice(deviceId: string): Promise<void> {
    return request<void>(`/api/v1/devices/${deviceId}`, { method: "DELETE" });
  },

  createSession(params: {
    deviceId?: string;
    deviceCode?: string;
    accessMode: "attended" | "unattended";
    unattendedSecret?: string;
  }): Promise<CreateSessionResponse> {
    return request<CreateSessionResponse>("/api/v1/sessions", {
      method: "POST",
      body: JSON.stringify({
        device_id: params.deviceId ?? null,
        device_code: params.deviceCode ?? null,
        access_mode: params.accessMode,
        unattended_secret: params.unattendedSecret ?? null,
      }),
    });
  },

  getSession(sessionId: string): Promise<CreateSessionResponse> {
    return request<CreateSessionResponse>(`/api/v1/sessions/${sessionId}`);
  },

  updateSession(
    sessionId: string,
    patch: { status?: "active" | "ended" | "rejected" | "failed"; transport_type?: string }
  ): Promise<SessionRecord> {
    return request<SessionRecord>(`/api/v1/sessions/${sessionId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  getIceServers(): Promise<IceServer[]> {
    return request<IceServer[]>("/api/v1/ice-servers");
  },

  listAuditLogs(): Promise<AuditLog[]> {
    return request<AuditLog[]>("/api/v1/audit-logs");
  },

  pollSignals(
    sessionId: string,
    afterId: number,
    role: "host" | "controller"
  ): Promise<{ session: SessionRecord; messages: SignalMessage[] }> {
    return request<{ session: SessionRecord; messages: SignalMessage[] }>(
      `/api/v1/signaling?session_id=${encodeURIComponent(sessionId)}&after_id=${afterId}&role=${role}`
    );
  },

  sendSignal(params: {
    sessionId: string;
    sender: "host" | "controller";
    type: SignalMessageType;
    payload?: Record<string, unknown>;
  }): Promise<SignalMessage> {
    return request<SignalMessage>("/api/v1/signaling", {
      method: "POST",
      body: JSON.stringify({
        session_id: params.sessionId,
        sender: params.sender,
        type: params.type,
        payload: params.payload ?? {},
      }),
    });
  },
};

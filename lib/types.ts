export interface PublicUser {
  id: string;
  email: string;
  display_name: string;
  role: "admin" | "operator" | "viewer";
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface Device {
  id: string;
  owner_id: string;
  device_code: string;
  name: string;
  os_platform: "windows" | "macos" | "linux" | "other";
  architecture: string;
  agent_version: string;
  unattended_enabled: boolean;
  online: boolean;
  last_seen_at: string | null;
  created_at: string;
}

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface SessionRecord {
  id: string;
  device_id: string;
  controller_user_id: string;
  access_mode: "attended" | "unattended";
  status: "pending" | "active" | "ended" | "rejected" | "failed";
  transport_type: string | null;
  started_at: string;
  ended_at: string | null;
}

export interface CreateSessionResponse {
  session: SessionRecord;
  device: Device;
  ice_servers: IceServer[];
}

export interface AuditLog {
  id: number;
  user_id: string | null;
  device_id: string | null;
  action: string;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface StreamStats {
  rttMs: number | null;
  bitrateKbps: number | null;
  fps: number | null;
  resolution: string;
  candidateType: "direct-p2p" | "turn-relay" | "local-loopback" | "unknown";
}

export type SignalMessageType =
  | "session_request"
  | "session_response"
  | "offer"
  | "answer"
  | "ice_candidate"
  | "hangup";

export interface SignalMessage {
  id: number;
  session_id: string;
  sender: "host" | "controller";
  type: SignalMessageType;
  payload: Record<string, unknown>;
  created_at: string;
}

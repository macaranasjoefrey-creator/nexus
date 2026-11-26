import crypto from "crypto";
import fs from "fs";
import path from "path";
import type {
  AuditLog,
  Device,
  PublicUser,
  SessionRecord,
  SignalMessage,
  SignalMessageType,
} from "@/lib/types";
import { hashSecret } from "./crypto";

interface StoredUser {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  role: PublicUser["role"];
  created_at: string;
}

interface StoredDevice {
  id: string;
  owner_id: string;
  device_code: string;
  name: string;
  os_platform: Device["os_platform"];
  architecture: string;
  agent_version: string;
  unattended_enabled: boolean;
  unattended_secret_hash: string | null;
  default_online: boolean;
  last_heartbeat_ms: number | null;
  last_seen_at: string | null;
  created_at: string;
}

interface DatabaseSchema {
  users: StoredUser[];
  devices: StoredDevice[];
  sessions: SessionRecord[];
  audit_logs: AuditLog[];
  signals: SignalMessage[];
  next_audit_id: number;
  next_signal_id: number;
}

const DB_PATH = path.join(process.cwd(), ".data", "nexusdesk-db.json");

const globalStore = globalThis as unknown as {
  __nexusdeskDb?: DatabaseSchema;
};

function createSeedDatabase(): DatabaseSchema {
  const now = new Date();
  const demoUserId = "11111111-1111-4111-8111-111111111111";
  const demoPassHash = hashSecret("demo1234");
  const demoPinHash = hashSecret("nexus123");

  const d1 = "22222222-2222-4222-8222-222222222201";
  const d2 = "22222222-2222-4222-8222-222222222202";
  const d3 = "22222222-2222-4222-8222-222222222203";
  const d4 = "22222222-2222-4222-8222-222222222204";

  const isoMinusMins = (mins: number) =>
    new Date(now.getTime() - mins * 60_000).toISOString();

  return {
    users: [
      {
        id: demoUserId,
        email: "operator@nexusdesk.io",
        display_name: "Alex Mercer",
        password_hash: demoPassHash,
        role: "admin",
        created_at: isoMinusMins(4320),
      },
    ],
    devices: [
      {
        id: d1,
        owner_id: demoUserId,
        device_code: "482-910-337",
        name: "eng-workstation-01",
        os_platform: "linux",
        architecture: "x86_64",
        agent_version: "0.4.2",
        unattended_enabled: true,
        unattended_secret_hash: demoPinHash,
        default_online: true,
        last_heartbeat_ms: null,
        last_seen_at: isoMinusMins(1),
        created_at: isoMinusMins(3200),
      },
      {
        id: d2,
        owner_id: demoUserId,
        device_code: "719-204-885",
        name: "prod-build-mac",
        os_platform: "macos",
        architecture: "arm64",
        agent_version: "0.4.2",
        unattended_enabled: false,
        unattended_secret_hash: null,
        default_online: true,
        last_heartbeat_ms: null,
        last_seen_at: isoMinusMins(2),
        created_at: isoMinusMins(2800),
      },
      {
        id: d3,
        owner_id: demoUserId,
        device_code: "305-641-992",
        name: "win11-qa-rig-04",
        os_platform: "windows",
        architecture: "x86_64",
        agent_version: "0.4.1",
        unattended_enabled: true,
        unattended_secret_hash: demoPinHash,
        default_online: true,
        last_heartbeat_ms: null,
        last_seen_at: isoMinusMins(1),
        created_at: isoMinusMins(1900),
      },
      {
        id: d4,
        owner_id: demoUserId,
        device_code: "864-112-409",
        name: "edge-gateway-arm",
        os_platform: "linux",
        architecture: "arm64",
        agent_version: "0.3.9",
        unattended_enabled: true,
        unattended_secret_hash: demoPinHash,
        default_online: false,
        last_heartbeat_ms: null,
        last_seen_at: isoMinusMins(260),
        created_at: isoMinusMins(4100),
      },
    ],
    sessions: [],
    audit_logs: [
      {
        id: 1,
        user_id: demoUserId,
        device_id: d1,
        action: "device.unattended_updated",
        metadata: { enabled: true, hostname: "eng-workstation-01" },
        ip_address: "10.24.8.14",
        created_at: isoMinusMins(140),
      },
      {
        id: 2,
        user_id: demoUserId,
        device_id: d3,
        action: "session.ended",
        metadata: { access_mode: "unattended", transport: "direct-p2p", duration_sec: 412 },
        ip_address: "10.24.8.14",
        created_at: isoMinusMins(52),
      },
      {
        id: 3,
        user_id: demoUserId,
        device_id: d2,
        action: "device.registered",
        metadata: { name: "prod-build-mac", device_code: "719-204-885" },
        ip_address: "10.24.8.14",
        created_at: isoMinusMins(2800),
      },
    ],
    signals: [],
    next_audit_id: 4,
    next_signal_id: 1,
  };
}

function loadDb(): DatabaseSchema {
  if (globalStore.__nexusdeskDb) {
    return globalStore.__nexusdeskDb;
  }

  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, "utf8");
      const parsed = JSON.parse(raw) as DatabaseSchema;
      globalStore.__nexusdeskDb = parsed;
      return parsed;
    }
  } catch {
    // Fallback to fresh seed if file read fails
  }

  const seeded = createSeedDatabase();
  globalStore.__nexusdeskDb = seeded;
  persistDb(seeded);
  return seeded;
}

function persistDb(db: DatabaseSchema): void {
  try {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf8");
  } catch {
    // In-memory store remains active even if filesystem is read-only
  }
}

export function toPublicUser(u: StoredUser): PublicUser {
  return {
    id: u.id,
    email: u.email,
    display_name: u.display_name,
    role: u.role,
  };
}

export function toDeviceView(d: StoredDevice): Device {
  const hasRecentHeartbeat =
    d.last_heartbeat_ms !== null && Date.now() - d.last_heartbeat_ms < 45_000;
  return {
    id: d.id,
    owner_id: d.owner_id,
    device_code: d.device_code,
    name: d.name,
    os_platform: d.os_platform,
    architecture: d.architecture,
    agent_version: d.agent_version,
    unattended_enabled: d.unattended_enabled,
    online: d.default_online || hasRecentHeartbeat,
    last_seen_at: d.last_seen_at,
    created_at: d.created_at,
  };
}

export function generateDeviceCode(): string {
  const n = crypto.randomInt(100_000_000, 999_999_999).toString();
  return `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6, 9)}`;
}

export const db = {
  findUserByEmail(email: string): StoredUser | undefined {
    const data = loadDb();
    return data.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  },

  findUserById(id: string): StoredUser | undefined {
    const data = loadDb();
    return data.users.find((u) => u.id === id);
  },

  createUser(email: string, displayName: string, passwordHash: string): StoredUser {
    const data = loadDb();
    const user: StoredUser = {
      id: crypto.randomUUID(),
      email: email.toLowerCase(),
      display_name: displayName,
      password_hash: passwordHash,
      role: "operator",
      created_at: new Date().toISOString(),
    };
    data.users.push(user);

    // Provision a starter virtual endpoint for newly registered accounts so they can immediately test remote control
    const starterDevice: StoredDevice = {
      id: crypto.randomUUID(),
      owner_id: user.id,
      device_code: generateDeviceCode(),
      name: "cloud-workstation-01",
      os_platform: "linux",
      architecture: "x86_64",
      agent_version: "0.4.2",
      unattended_enabled: true,
      unattended_secret_hash: hashSecret("nexus123"),
      default_online: true,
      last_heartbeat_ms: null,
      last_seen_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };
    data.devices.push(starterDevice);

    persistDb(data);
    return user;
  },

  listDevicesByOwner(ownerId: string): Device[] {
    const data = loadDb();
    return data.devices
      .filter((d) => d.owner_id === ownerId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(toDeviceView);
  },

  findDeviceByIdForOwner(id: string, ownerId: string): StoredDevice | undefined {
    const data = loadDb();
    return data.devices.find((d) => d.id === id && d.owner_id === ownerId);
  },

  findDeviceByCodeForOwner(code: string, ownerId: string): StoredDevice | undefined {
    const data = loadDb();
    return data.devices.find((d) => d.device_code === code && d.owner_id === ownerId);
  },

  createDevice(params: {
    ownerId: string;
    name: string;
    osPlatform: Device["os_platform"];
    architecture: string;
    agentVersion: string;
  }): StoredDevice {
    const data = loadDb();
    const device: StoredDevice = {
      id: crypto.randomUUID(),
      owner_id: params.ownerId,
      device_code: generateDeviceCode(),
      name: params.name,
      os_platform: params.osPlatform,
      architecture: params.architecture,
      agent_version: params.agentVersion,
      unattended_enabled: false,
      unattended_secret_hash: null,
      default_online: true,
      last_heartbeat_ms: Date.now(),
      last_seen_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };
    data.devices.push(device);
    persistDb(data);
    return device;
  },

  heartbeatDevice(deviceId: string, ownerId: string): StoredDevice | undefined {
    const data = loadDb();
    const device = data.devices.find((d) => d.id === deviceId && d.owner_id === ownerId);
    if (!device) return undefined;
    device.last_heartbeat_ms = Date.now();
    device.last_seen_at = new Date().toISOString();
    persistDb(data);
    return device;
  },

  updateDeviceUnattended(
    deviceId: string,
    ownerId: string,
    enabled: boolean,
    secretHash: string | null
  ): StoredDevice | undefined {
    const data = loadDb();
    const device = data.devices.find((d) => d.id === deviceId && d.owner_id === ownerId);
    if (!device) return undefined;
    device.unattended_enabled = enabled;
    device.unattended_secret_hash = secretHash;
    persistDb(data);
    return device;
  },

  deleteDevice(deviceId: string, ownerId: string): boolean {
    const data = loadDb();
    const idx = data.devices.findIndex((d) => d.id === deviceId && d.owner_id === ownerId);
    if (idx === -1) return false;
    data.devices.splice(idx, 1);
    persistDb(data);
    return true;
  },

  createSession(params: {
    deviceId: string;
    controllerUserId: string;
    accessMode: SessionRecord["access_mode"];
    status: SessionRecord["status"];
  }): SessionRecord {
    const data = loadDb();
    const session: SessionRecord = {
      id: crypto.randomUUID(),
      device_id: params.deviceId,
      controller_user_id: params.controllerUserId,
      access_mode: params.accessMode,
      status: params.status,
      transport_type: null,
      started_at: new Date().toISOString(),
      ended_at: null,
    };
    data.sessions.push(session);
    persistDb(data);
    return session;
  },

  findSessionById(sessionId: string): SessionRecord | undefined {
    const data = loadDb();
    return data.sessions.find((s) => s.id === sessionId);
  },

  findPendingSessionsForDevice(deviceId: string): SessionRecord[] {
    const data = loadDb();
    return data.sessions.filter((s) => s.device_id === deviceId && s.status === "pending");
  },

  updateSession(
    sessionId: string,
    patch: Partial<Pick<SessionRecord, "status" | "transport_type" | "ended_at">>
  ): SessionRecord | undefined {
    const data = loadDb();
    const session = data.sessions.find((s) => s.id === sessionId);
    if (!session) return undefined;
    if (patch.status !== undefined) session.status = patch.status;
    if (patch.transport_type !== undefined) session.transport_type = patch.transport_type;
    if (patch.ended_at !== undefined) session.ended_at = patch.ended_at;
    persistDb(data);
    return session;
  },

  appendAudit(params: {
    userId: string | null;
    deviceId: string | null;
    action: string;
    metadata?: Record<string, unknown>;
    ipAddress?: string | null;
  }): AuditLog {
    const data = loadDb();
    const entry: AuditLog = {
      id: data.next_audit_id++,
      user_id: params.userId,
      device_id: params.deviceId,
      action: params.action,
      metadata: params.metadata ?? {},
      ip_address: params.ipAddress ?? null,
      created_at: new Date().toISOString(),
    };
    data.audit_logs.unshift(entry);
    if (data.audit_logs.length > 200) {
      data.audit_logs.length = 200;
    }
    persistDb(data);
    return entry;
  },

  listAuditLogs(userId: string): AuditLog[] {
    const data = loadDb();
    return data.audit_logs.filter((l) => l.user_id === userId).slice(0, 50);
  },

  pushSignal(params: {
    sessionId: string;
    sender: SignalMessage["sender"];
    type: SignalMessageType;
    payload: Record<string, unknown>;
  }): SignalMessage {
    const data = loadDb();
    const msg: SignalMessage = {
      id: data.next_signal_id++,
      session_id: params.sessionId,
      sender: params.sender,
      type: params.type,
      payload: params.payload,
      created_at: new Date().toISOString(),
    };
    data.signals.push(msg);
    if (data.signals.length > 500) {
      data.signals.splice(0, data.signals.length - 500);
    }
    persistDb(data);
    return msg;
  },

  pollSignals(sessionId: string, afterId: number, recipient: "host" | "controller"): SignalMessage[] {
    const data = loadDb();
    return data.signals.filter(
      (s) => s.session_id === sessionId && s.id > afterId && s.sender !== recipient
    );
  },
};

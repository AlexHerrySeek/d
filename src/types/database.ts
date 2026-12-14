export type KeyStatus = "pending" | "active" | "expired" | "revoked";
export type DeviceStatus = "active" | "banned" | "revoked";
export type ApplicationStatus = "active" | "inactive";
export type CheckpointStatus = "active" | "disabled";
export type CheckpointType = "info" | "confirm" | "wait" | "custom";
export type SessionStatus = "pending" | "completed" | "expired" | "cancelled";
export type ApiClientStatus = "active" | "revoked" | "expired";
export type AdminRole = "owner" | "admin" | "moderator";
export type DevicePlatform = "android" | "ios" | "web";

export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: AdminRole | null;
  created_at: string;
  updated_at: string;
};

export type Application = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: ApplicationStatus;
  key_expiration_hours: number;
  checkpoint_required: boolean;
  checkpoint_ids: string[] | null;
  platform_support: string[] | null;
  device_limit: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ApiClient = {
  id: string;
  application_id: string;
  client_id: string;
  secret_prefix: string | null;
  secret_hash: string;
  permissions: string[] | null;
  rate_limit_per_minute: number;
  status: ApiClientStatus;
  expires_at: string | null;
  last_used_at: string | null;
  created_by: string | null;
  created_at: string;
  revoked_at: string | null;
};

export type Device = {
  id: string;
  device_id: string;
  hwid_hash: string;
  platform: DevicePlatform;
  app_id: string;
  key_id: string | null;
  status: DeviceStatus;
  device_token_hash: string;
  last_verified_at: string | null;
  last_ip: string | null;
  user_agent: string | null;
  client_version: string | null;
  banned_at: string | null;
  banned_reason: string | null;
  created_at: string;
  updated_at: string;
};

export type Key = {
  id: string;
  app_id: string;
  device_id: string | null;
  key_hash: string;
  key_ciphertext: string;
  key_length: number;
  key_format: Record<string, unknown> | null;
  status: KeyStatus;
  expiration_hours: number;
  activated_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  deleted_at: string | null;
  last_verified_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type KeyHistory = {
  id: string;
  key_id: string;
  device_id: string | null;
  event: string;
  success: boolean;
  actor_user_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  request_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

export type Checkpoint = {
  id: string;
  app_id: string | null;
  name: string;
  description: string | null;
  position: number;
  required: boolean;
  checkpoint_type: CheckpointType;
  config: Record<string, unknown> | null;
  status: CheckpointStatus;
  redirect_url: string | null;
  created_at: string;
  updated_at: string;
};

export type CheckpointSession = {
  id: string;
  session_token_hash: string;
  app_id: string;
  device_id: string;
  status: SessionStatus;
  created_at: string;
  expires_at: string;
  completed_at: string | null;
  last_activity_at: string;
  attempts: number;
  ip_address: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown> | null;
};

export type CheckpointCompletion = {
  id: string;
  session_id: string;
  checkpoint_id: string;
  completion_token_hash: string;
  completed_at: string;
  verified_at: string;
  request_id: string | null;
  metadata: Record<string, unknown> | null;
};

export type AuthenticationLog = {
  id: string;
  app_id: string | null;
  device_id: string | null;
  key_id: string | null;
  event: string;
  success: boolean;
  failure_reason: string | null;
  ip_address: string | null;
  user_agent: string | null;
  request_id: string | null;
  created_at: string;
};

export type AdminLog = {
  id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  ip_address: string | null;
  user_agent: string | null;
  request_id: string | null;
  created_at: string;
};

export type ApiUsage = {
  id: string;
  api_client_id: string | null;
  method: string;
  path: string;
  status_code: number;
  latency_ms: number | null;
  ip_address: string | null;
  request_id: string | null;
  created_at: string;
};

export type WebhookEvent = {
  id: string;
  api_client_id: string | null;
  event_type: string;
  payload: Record<string, unknown>;
  status: "pending" | "delivered" | "failed";
  attempts: number;
  next_retry_at: string | null;
  delivered_at: string | null;
  last_error: string | null;
  created_at: string;
};


export type WebhookDefinition = {
  id: string;
  application_id: string;
  url: string;
  secret: string | null;
  events: string[];
  active: boolean;
  created_at: string;
  updated_at: string;
};

import { z } from "zod";
import { isUuid as isUuidLike } from "./crypto";

const uuid = z.string().uuid();
const platform = z.enum(["android", "ios", "web"]);
const keyStatus = z.enum(["pending", "active", "expired", "revoked"]);

export const deviceRegistrationSchema = z.object({
  deviceId: uuid,
  hwid: z.string().min(8).max(512),
  platform: platform.default("web"),
  appId: uuid.optional(),
  clientVersion: z.string().max(32).optional(),
  userAgent: z.string().max(512).optional(),
});

export const deviceStatusSchema = z.object({
  deviceId: uuid,
  hwid: z.string().min(8).max(512).optional(),
});

export const deviceResetSchema = z.object({
  deviceId: uuid,
  deviceToken: z.string().min(16).max(256).optional(),
});

export const checkpointCreateSchema = z.object({
  deviceId: uuid,
  appId: uuid.optional(),
  requestedAt: z.string().datetime().optional(),
});

export const checkpointCompleteSchema = z.object({
  sessionId: uuid,
  deviceId: uuid,
  clientNonce: z.string().max(128).optional(),
});

export const checkpointStatusSchema = z.object({
  sessionId: uuid,
  deviceId: uuid,
});

export const keyStatusSchema = z.object({
  deviceId: uuid,
});

export const keyVerifySchema = z.object({
  key: z.string().min(8).max(128),
  deviceId: uuid,
  deviceToken: z.string().min(16).max(256).optional(),
});

export const keyActivateSchema = z.object({
  key: z.string().min(8).max(128),
  deviceId: uuid,
  deviceToken: z.string().min(16).max(256).optional(),
});

export const keyRefreshSchema = z.object({
  key: z.string().min(8).max(128),
  deviceId: uuid,
  deviceToken: z.string().min(16).max(256).optional(),
});

export const keyRevokeSchema = z.object({
  key: z.string().min(8).max(128).optional(),
  deviceId: uuid,
  deviceToken: z.string().min(16).max(256).optional(),
});

export const adminKeyCreateSchema = z.object({
  mode: z.enum(["auto", "manual", "bulk"]).default("auto"),
  count: z.number().int().min(1).max(500).default(1),
  keyLength: z.number().int().min(8).max(64).default(16),
  groupSize: z.number().int().min(1).max(12).default(4),
  separator: z.string().max(8).default("-"),
  prefix: z.string().max(12).default(""),
  suffix: z.string().max(12).default(""),
  uppercase: z.boolean().default(true),
  expirationHours: z.number().int().min(1).max(87_600).default(24),
  appId: uuid.optional(),
  deviceId: uuid.optional(),
  manualKey: z.string().min(8).max(128).optional(),
});

export const adminKeyExtendSchema = z.object({
  keyId: uuid,
  hours: z.number().int().min(1).max(87_600).default(24),
  reason: z.string().max(256).optional(),
});

export const adminKeyRevokeSchema = z.object({
  keyId: uuid,
  reason: z.string().max(256).optional(),
});

export const adminKeyDeleteSchema = z.object({
  keyId: uuid,
  permanent: z.boolean().default(false),
});

export const adminDeviceBanSchema = z.object({
  deviceId: uuid,
  reason: z.string().max(256).optional(),
});

export const adminDeviceUnbanSchema = z.object({
  deviceId: uuid,
});

export const adminDeviceResetSchema = z.object({
  deviceId: uuid,
  revokeKey: z.boolean().default(true),
});

export const applicationCreateSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z.string().min(2).max(60),
  description: z.string().max(1000).optional(),
  status: z.enum(["active", "inactive"]).default("active"),
  keyExpirationHours: z.number().int().min(1).max(87_600).default(24),
  checkpointRequired: z.boolean().default(true),
  checkpointIds: z.array(uuid).max(100).optional(),
  platformSupport: z.array(platform).max(3).default(["android", "ios"]),
  deviceLimit: z.number().int().min(0).max(1_000_000).default(0),
  createApiClient: z.boolean().default(true),
});

export const applicationUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  slug: z.string().min(2).max(60).optional(),
  description: z.string().max(1000).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  keyExpirationHours: z.number().int().min(1).max(87_600).optional(),
  checkpointRequired: z.boolean().optional(),
  checkpointIds: z.array(uuid).max(100).optional(),
  platformSupport: z.array(platform).max(3).optional(),
  deviceLimit: z.number().int().min(0).max(1_000_000).optional(),
});

export const adminCheckpointCreateSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(1000).optional(),
  appId: uuid.optional(),
  position: z.number().int().min(0).max(10_000).default(0),
  required: z.boolean().default(true),
  checkpointType: z.enum(["info", "confirm", "wait", "custom"]).default("confirm"),
  config: z.record(z.unknown()).default({}),
  redirectUrl: z.string().url().max(2048).optional(),
  status: z.enum(["active", "disabled"]).default("active"),
});

export const checkpointUpdateSchema = adminCheckpointCreateSchema.partial().extend({
  status: z.enum(["active", "disabled"]).optional(),
});

export const checkpointReorderSchema = z.object({
  checkpointIds: z.array(uuid).min(1).max(100),
});

export const apiClientCreateSchema = z.object({
  applicationId: uuid,
  name: z.string().min(2).max(120).default("Default client"),
  permissions: z.array(z.enum(["read", "write", "admin", "webhooks"])).min(1).max(4),
  rateLimitPerMinute: z.number().int().min(1).max(100_000).default(120),
  expiresInDays: z.number().int().min(1).max(3650).optional(),
});

export const apiClientUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  permissions: z.array(z.enum(["read", "write", "admin", "webhooks"])).min(1).max(4).optional(),
  rateLimitPerMinute: z.number().int().min(1).max(100_000).optional(),
  status: z.enum(["active", "revoked"]).optional(),
});

export const webhookCreateSchema = z.object({
  applicationId: uuid,
  url: z.string().url().max(2048),
  events: z.array(z.string().min(2).max(80)).min(1).max(20).default(["key.activated", "key.revoked"]),
  secret: z.string().max(512).optional(),
  active: z.boolean().default(true),
});

export const webhookUpdateSchema = webhookCreateSchema.partial().extend({
  active: z.boolean().optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminKeysQuerySchema = paginationSchema.extend({
  status: keyStatus.optional(),
  applicationId: uuid.optional(),
  deviceId: uuid.optional(),
  search: z.string().max(120).optional(),
  includeDeleted: z.boolean().default(false),
});

export const adminDevicesQuerySchema = paginationSchema.extend({
  platform: platform.optional(),
  status: z.enum(["active", "banned", "revoked"]).optional(),
  applicationId: uuid.optional(),
  search: z.string().max(120).optional(),
});

export const adminLogsQuerySchema = paginationSchema.extend({
  applicationId: uuid.optional(),
  event: z.string().max(80).optional(),
  status: z.enum(["success", "failure"]).optional(),
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
});

export const checkpointStatsQuerySchema = z.object({
  applicationId: uuid.optional(),
  days: z.coerce.number().int().min(1).max(90).default(30),
});

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && isUuidLike(value);
}

export type KeyCreateInput = z.infer<typeof adminKeyCreateSchema>;
export type ApplicationCreateInput = z.infer<typeof applicationCreateSchema>;

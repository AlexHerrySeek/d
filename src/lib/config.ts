import { z } from "zod";

export const ENV_KEYS = {
  supabaseUrl: "NEXT_PUBLIC_SUPABASE_URL",
  anonKey: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  serviceRoleKey: "SUPABASE_SERVICE_ROLE_KEY",
  keyEncryptionKey: "KEY_ENCRYPTION_KEY",
  hwidPepper: "HWID_PEPPER",
  appId: "NEXT_PUBLIC_APP_ID",
  siteUrl: "NEXT_PUBLIC_SITE_URL",
} as const;

export type EnvKey = (typeof ENV_KEYS)[keyof typeof ENV_KEYS];

function requiredUrl(name: EnvKey): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getSupabaseUrl(): string {
  return requiredUrl(ENV_KEYS.supabaseUrl);
}

export function getAnonKey(): string {
  return requiredUrl(ENV_KEYS.anonKey);
}

export function getServiceRoleKey(): string {
  return requiredUrl(ENV_KEYS.serviceRoleKey);
}

export function hasSupabaseConfig(): boolean {
  return Boolean(
    process.env[ENV_KEYS.supabaseUrl] &&
      process.env[ENV_KEYS.anonKey] &&
      process.env[ENV_KEYS.serviceRoleKey],
  );
}

export function getConfigError(key: EnvKey): string {
  return `Environment variable ${key} is required. Copy .env.example to .env.local and complete the Supabase setup.`;
}

export function getAppId(): string {
  return process.env[ENV_KEYS.appId] || "";
}

export function getSiteUrl(): string {
  return process.env[ENV_KEYS.siteUrl] || "http://localhost:3000";
}

export function getKeyEncryptionKey(): Buffer {
  const raw = process.env[ENV_KEYS.keyEncryptionKey];
  if (!raw) {
    throw new Error(getConfigError(ENV_KEYS.keyEncryptionKey));
  }
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length !== 32) {
    throw new Error(
      `${ENV_KEYS.keyEncryptionKey} must be exactly 32 bytes encoded as base64. Generate one with: openssl rand -base64 32`,
    );
  }
  return decoded;
}

export function getHwidPepper(): string {
  const raw = process.env[ENV_KEYS.hwidPepper];
  if (!raw || raw.length < 16) {
    throw new Error(
      `${ENV_KEYS.hwidPepper} must be set to a random value of at least 16 characters. Generate one with: openssl rand -hex 32`,
    );
  }
  return raw;
}

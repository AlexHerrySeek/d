import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regression coverage for bounded lookups. The Supabase admin client is
 * replaced with a tiny in-memory builder that mimics the chainable API the
 * services use (`select` → `eq`/`is` → `limit` → `maybeSingle`).
 */
const mocks = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  const tables: Record<string, Row[]> = {};
  const builderFor = (table: string) => {
    let limitValue: number | undefined;
    let sortColumn: string | undefined;
    let sortDescending = false;
    const predicates: Array<(row: Row) => boolean> = [];
    const match = (column: string, value: unknown) => (row: Row) => {
      const actual = row[column];
      if (value === null) return actual === null || actual === undefined;
      return String(actual) === String(value);
    };
    const matches = (row: Row) => predicates.every((predicate) => predicate(row));
    const sortRows = (rows: Row[]) => {
      if (!sortColumn) return rows;
      const factor = sortDescending ? -1 : 1;
      return [...rows].sort((left, right) => {
        const a = String(left[sortColumn as string] ?? "");
        const b = String(right[sortColumn as string] ?? "");
        return a < b ? -factor : a > b ? factor : 0;
      });
    };
    const pushFilter = (column: string, value: unknown) => {
      predicates.push(match(column, value));
    };
    const api = {
      select: () => api,
      eq: (column: string, value: unknown) => {
        pushFilter(column, value);
        return api;
      },
      is: (column: string, value: unknown) => {
        pushFilter(column, value);
        return api;
      },
      order: (column: string, options?: { ascending?: boolean }) => {
        sortColumn = column;
        sortDescending = options?.ascending === false;
        return api;
      },
      limit: (count: number) => {
        limitValue = count;
        return api;
      },
      maybeSingle: async () => {
        const rows = sortRows((tables[table] ?? []).filter(matches));
        const scoped = limitValue === undefined ? rows : rows.slice(0, limitValue);
        return { data: scoped.length === 0 ? null : scoped[0], error: null };
      },
      then: (resolve: (value: unknown) => unknown) => {
        const rows = sortRows((tables[table] ?? []).filter(matches));
        const scoped = limitValue === undefined ? rows : rows.slice(0, limitValue);
        return Promise.resolve({ data: scoped, error: null }).then(resolve);
      },
    };
    return api;
  };
  const client = {
    from: (table: string) => builderFor(table),
    __tables: tables,
  };
  return { client };
});

vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => mocks.client,
}));

vi.mock("@/lib/config", () => ({
  getAppId: () => "11111111-1111-4111-8111-111111111111",
}));

import { resolveApplication } from "@/lib/services/devices";
import { getKeyForDevice } from "@/lib/services/keys";

const APP_ID = "2457bcc4-225a-411e-9bbd-14e18f2ec03e";
const DEVICE_ID = "f1c2a3b4-1234-4abc-9def-0123456789ab";

const application = {
  id: APP_ID,
  name: "ZUME Demo App",
  slug: "zume-demo",
  status: "active",
  key_expiration_hours: 24,
  checkpoint_required: false,
  checkpoint_ids: [],
  platform_support: ["android", "ios"],
  device_limit: 0,
  created_at: "2026-12-14T00:00:00Z",
  updated_at: "2026-12-14T00:00:00Z",
};

const device = { id: DEVICE_ID, device_id: DEVICE_ID, app_id: APP_ID };

beforeEach(() => {
  for (const table of Object.keys(mocks.client.__tables)) {
    delete mocks.client.__tables[table];
  }
});

describe("resolveApplication", () => {
  it("falls back to the first application when no app id is supplied", async () => {
    mocks.client.__tables.applications = [application];
    await expect(resolveApplication()).resolves.toMatchObject({ id: APP_ID, slug: "zume-demo" });
  });

  it("returns 404 when no application exists", async () => {
    mocks.client.__tables.applications = [];
    await expect(resolveApplication()).rejects.toMatchObject({ status: 404 });
  });

  it("returns 404 when the requested application does not exist", async () => {
    mocks.client.__tables.applications = [application];
    await expect(resolveApplication("99999999-9999-4999-8999-999999999999")).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });
});

describe("getKeyForDevice", () => {
  it("returns null when the device has no key", async () => {
    mocks.client.__tables.keys = [];
    await expect(getKeyForDevice(device as never)).resolves.toBeNull();
  });

  it("returns the most recently created key", async () => {
    const older = { id: "11111111-1111-4111-8111-111111111111", device_id: DEVICE_ID, created_at: "2026-01-01T00:00:00Z" };
    const newer = { id: "22222222-2222-4222-8222-222222222222", device_id: DEVICE_ID, created_at: "2026-02-01T00:00:00Z" };
    mocks.client.__tables.keys = [older, newer];
    await expect(getKeyForDevice(device as never)).resolves.toMatchObject({ id: newer.id });
  });
});

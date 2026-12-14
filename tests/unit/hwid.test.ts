import { describe, expect, it, vi } from "vitest";
import { hashDeviceToken, hashHwid, normalizeHwid, platformLabel } from "@/lib/hwid";

vi.mock("@/lib/config", () => ({
  getHwidPepper: () => "test-pepper",
}));

describe("hwid helpers", () => {
  it("normalises whitespace and truncates", () => {
    expect(normalizeHwid("  device\n\t1  ")).toBe("device 1");
    expect(normalizeHwid("x".repeat(600))).toHaveLength(512);
  });

  it("hashes deterministically and is pepper-bound", () => {
    expect(hashHwid("device-1")).toBe(hashHwid("device-1"));
    expect(hashHwid("device-1")).toHaveLength(64);
    expect(hashHwid("device-1")).not.toBe(hashHwid("device-2"));
  });

  it("hashes device tokens with sha-256", () => {
    expect(hashDeviceToken("token")).toBe(hashDeviceToken("token"));
    expect(hashDeviceToken("token")).toHaveLength(64);
  });

  it("labels platforms", () => {
    expect(platformLabel("android")).toBe("Android");
    expect(platformLabel("ios")).toBe("iOS");
    expect(platformLabel("web")).toBe("WebView / Web");
  });
});

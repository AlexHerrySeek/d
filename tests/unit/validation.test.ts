import { describe, expect, it } from "vitest";
import {
  deviceRegistrationSchema,
  keyStatusSchema,
  checkpointCompleteSchema,
} from "@/lib/validation";

const UUID = "f1c2a3b4-1234-4abc-9def-0123456789ab";

describe("validation schemas", () => {
  it("accepts a valid registration payload", () => {
    const parsed = deviceRegistrationSchema.parse({
      deviceId: UUID,
      hwid: "android:abc123",
      platform: "android",
      appId: UUID,
    });
    expect(parsed.platform).toBe("android");
  });

  it("rejects invalid UUIDs and short HWIDs", () => {
    expect(() => deviceRegistrationSchema.parse({ deviceId: "nope", hwid: "android:abc123" })).toThrow();
    expect(() => deviceRegistrationSchema.parse({ deviceId: UUID, hwid: "short" })).toThrow();
  });

  it("defaults the platform to web", () => {
    const parsed = deviceRegistrationSchema.parse({ deviceId: UUID, hwid: "android:abc123" });
    expect(parsed.platform).toBe("web");
  });

  it("requires both session and device for checkpoint completion", () => {
    expect(() => checkpointCompleteSchema.parse({ sessionId: UUID })).toThrow();
    expect(checkpointCompleteSchema.parse({ sessionId: UUID, deviceId: UUID }).clientNonce).toBeUndefined();
  });

  it("requires a device for key status", () => {
    expect(keyStatusSchema.safeParse({}).success).toBe(false);
    expect(keyStatusSchema.safeParse({ deviceId: UUID }).success).toBe(true);
  });
});

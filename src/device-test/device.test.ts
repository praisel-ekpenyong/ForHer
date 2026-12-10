import { describe, expect, it } from "vitest";
import { formatDevice } from "./device.ts";

describe("device description", () => {
  it("names the model, Android version and Chrome version when the browser provides them", () => {
    expect(
      formatDevice(
        {
          model: "Tecno Spark 20",
          platform: "Android",
          platformVersion: "14.0.0",
          fullVersionList: [
            { brand: "Not A Brand", version: "99" },
            { brand: "Google Chrome", version: "120.0.6099.144" },
          ],
        },
        "fallback",
      ),
    ).toBe("Tecno Spark 20 · Android 14.0.0 · Google Chrome 120.0.6099.144");
  });

  it("falls back to the user-agent string when the browser says nothing", () => {
    expect(formatDevice({}, "Mozilla/5.0 (Linux; Android 10; K)")).toBe("Mozilla/5.0 (Linux; Android 10; K)");
  });

  it("skips a missing model instead of leaving an empty segment", () => {
    expect(formatDevice({ platform: "Android", platformVersion: "14" }, "fallback")).toBe("Android 14");
  });
});

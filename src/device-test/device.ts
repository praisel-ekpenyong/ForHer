/**
 * Describes the phone for the report. Chrome on Android freezes the user-agent
 * string, so ask the User-Agent Client Hints API for the model and real OS
 * version when the browser offers it. Test-only; removed from the PR before it
 * merges.
 */

interface DeviceInfo {
  model?: string;
  platform?: string;
  platformVersion?: string;
  fullVersionList?: { brand: string; version: string }[];
}

interface UAData {
  getHighEntropyValues(hints: readonly string[]): Promise<DeviceInfo>;
}

type NavigatorWithUAData = Navigator & { userAgentData?: UAData };

/** A one-line device description; falls back to the user-agent string. */
export function formatDevice(info: DeviceInfo, fallback: string): string {
  const browser =
    info.fullVersionList?.find((entry) => entry.brand === "Google Chrome") ?? info.fullVersionList?.[0];
  const platform = [info.platform, info.platformVersion].filter(Boolean).join(" ");
  const parts = [info.model, platform, browser && `${browser.brand} ${browser.version}`].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(" · ") : fallback;
}

export function userAgentString(): string {
  return navigator.userAgent;
}

export async function describeDevice(): Promise<string> {
  const uaData = (navigator as NavigatorWithUAData).userAgentData;
  if (!uaData) return navigator.userAgent;
  try {
    return formatDevice(
      await uaData.getHighEntropyValues(["model", "platform", "platformVersion", "fullVersionList"]),
      navigator.userAgent,
    );
  } catch {
    return navigator.userAgent;
  }
}

export type DeviceInfo = { label: string; key: string };

const BROWSERS: Array<[RegExp, string]> = [
  [/edg(e|a|ios)?\//i, "Edge"],
  [/opr\/|opera/i, "Opera"],
  [/firefox|fxios/i, "Firefox"],
  [/chrome|crios|chromium/i, "Chrome"],
  [/safari/i, "Safari"],
];
const SYSTEMS: Array<[RegExp, string]> = [
  [/iphone|ipad|ipod/i, "iOS"],
  [/android/i, "Android"],
  [/windows/i, "Windows"],
  [/mac os x|macintosh/i, "macOS"],
  [/cros/i, "ChromeOS"],
  [/linux|x11/i, "Linux"],
];

/** A short human label ("Chrome on Windows") and a stable key used to recognise known devices. */
export function parseDevice(userAgent?: string): DeviceInfo {
  const ua = userAgent ?? "";
  const browser = BROWSERS.find(([re]) => re.test(ua))?.[1] ?? "Unknown browser";
  const os = SYSTEMS.find(([re]) => re.test(ua))?.[1] ?? "Unknown system";
  return { label: `${browser} on ${os}`, key: `${browser}|${os}` };
}

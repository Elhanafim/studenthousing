// Server-side request forgery protection: the engine fetches URLs that come from
// admins, feeds and third-party pages, so every hop is checked before connecting.

import { BlockList, isIP } from "node:net";

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [
  ["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["2001:db8::", 32], ["100::", 64], ["2001::", 23],
] as const) blocked.addSubnet(net, prefix, "ipv6");

/** Hosts a test may allow explicitly (only honoured when NODE_ENV === "test"). */
function testAllowed(host: string): boolean {
  if (process.env.NODE_ENV !== "test") return false;
  return (process.env.COLLECTOR_TEST_ALLOW_HOSTS ?? "").split(",").map((s) => s.trim()).includes(host);
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) {
    const lower = address.toLowerCase();
    // IPv4-mapped (::ffff:a.b.c.d) and NAT64 (64:ff9b::a.b.c.d): judge the embedded IPv4.
    const mapped = lower.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicAddress(mapped[1]);
    if (lower.startsWith("::ffff:") || lower.startsWith("64:ff9b:")) return false;
    return !blocked.check(address, "ipv6");
  }
  return false;
}

export class BlockedUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedUrlError";
  }
}

/** Checks a URL before any connection: scheme, credentials, port, host name. */
export function assertSafeUrl(raw: string | URL): URL {
  let url: URL;
  try {
    url = new URL(raw.toString());
  } catch {
    throw new BlockedUrlError("URL invalide");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new BlockedUrlError(`Protocole refusé : ${url.protocol}`);
  if (url.username || url.password) throw new BlockedUrlError("Identifiants dans l'URL refusés");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (testAllowed(host)) return url;
  if (url.port && url.port !== "80" && url.port !== "443") throw new BlockedUrlError(`Port refusé : ${url.port}`);
  if (!host || host === "localhost" || /\.(localhost|local|internal|intranet|lan|home|corp)$/.test(host) || !host.includes(".")) {
    if (!isIP(host)) throw new BlockedUrlError(`Hôte refusé : ${host}`);
  }
  if (isIP(host) && !isPublicAddress(host)) throw new BlockedUrlError(`Adresse privée refusée : ${host}`);
  return url;
}

export function isTestAllowedHost(host: string): boolean {
  return testAllowed(host);
}

/** True when every address the host name resolves to is public (for requests made by a browser engine). */
export async function resolvesToPublic(host: string): Promise<boolean> {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (testAllowed(h)) return true;
  if (isIP(h)) return isPublicAddress(h);
  try {
    const { lookup } = await import("node:dns/promises");
    const list = await lookup(h, { all: true, verbatim: true });
    return list.length > 0 && list.every((a) => isPublicAddress(a.address));
  } catch {
    return false;
  }
}

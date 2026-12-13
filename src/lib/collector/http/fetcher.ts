// The only way the engine reaches the network. Node's own http(s) modules, so the
// address the socket connects to is the one that was checked (no DNS rebinding):
//   • every hop (redirects included) passes assertSafeUrl and a public-address lookup;
//   • bodies are capped before and after decompression;
//   • a hard timeout covers the whole request.
// In an egress-controlled environment (HTTPS_PROXY set, e.g. a CI or dev container),
// requests are tunnelled through the proxy with CONNECT.

import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import dns from "node:dns";
import zlib from "node:zlib";
import type { LookupFunction, Socket } from "node:net";
import { COLLECTOR } from "../config";
import { assertSafeUrl, BlockedUrlError, isPublicAddress, isTestAllowedHost } from "./ssrf";

export type FetchErrorCode = "BLOCKED_URL" | "TIMEOUT" | "TOO_LARGE" | "NETWORK" | "TOO_MANY_REDIRECTS" | "DNS";

export class FetchError extends Error {
  constructor(message: string, readonly code: FetchErrorCode, readonly retryable: boolean) {
    super(message);
    this.name = "FetchError";
  }
}

export type FetchOptions = {
  method?: "GET" | "HEAD" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  /** Called for every redirect target; return false to stop there. */
  allowRedirect?: (url: URL) => boolean;
};

export type FetchResult = {
  url: string; // final URL after redirects
  status: number;
  headers: Record<string, string>;
  body: Buffer;
  text(): string;
  redirects: string[];
};

const safeLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return (callback as (e: Error) => void)(err);
    const list = addresses as dns.LookupAddress[];
    const bad = list.find((a) => !isPublicAddress(a.address));
    if (bad && !isTestAllowedHost(hostname)) {
      return (callback as (e: Error) => void)(new BlockedUrlError(`${hostname} pointe vers une adresse privée`));
    }
    const wantAll = typeof options === "object" && options && (options as { all?: boolean }).all;
    if (wantAll) return (callback as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    return (callback as (e: null, a: string, f: number) => void)(null, list[0].address, list[0].family);
  });
};

function proxyUrl(): URL | null {
  if (process.env.COLLECTOR_DISABLE_PROXY === "1") return null;
  const raw = process.env.COLLECTOR_HTTPS_PROXY ?? process.env.HTTPS_PROXY ?? process.env.https_proxy;
  if (!raw) return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function noProxy(host: string): boolean {
  const list = (process.env.NO_PROXY ?? process.env.no_proxy ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.some((entry) => host === entry || (entry.startsWith(".") && host.endsWith(entry)) || host.endsWith(`.${entry}`));
}

/** Before tunnelling through a proxy, the target name must still resolve to public addresses (when we can resolve it). */
async function checkResolvable(host: string): Promise<void> {
  try {
    const addrs = await dns.promises.lookup(host, { all: true, verbatim: true });
    if (addrs.some((a) => !isPublicAddress(a.address)) && !isTestAllowedHost(host)) {
      throw new BlockedUrlError(`${host} pointe vers une adresse privée`);
    }
  } catch (err) {
    if (err instanceof BlockedUrlError) throw err;
    // Not resolvable locally: the proxy resolves it on its own network.
  }
}

function openTunnel(proxy: URL, host: string, port: number, timeoutMs: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: proxy.hostname,
      port: Number(proxy.port || 80),
      method: "CONNECT",
      path: `${host}:${port}`,
      headers: { host: `${host}:${port}` },
      timeout: timeoutMs,
    });
    req.on("connect", (res, socket) => {
      // The CONNECT request lets go of the socket here: its idle timeout must not keep running
      // (it would destroy the tunnel mid-request), and from now on the caller owns its errors.
      socket.setTimeout(0);
      socket.removeAllListeners("timeout");
      if (res.statusCode !== 200) {
        socket.destroy();
        reject(new FetchError(`Proxy CONNECT ${res.statusCode}`, "NETWORK", (res.statusCode ?? 500) >= 500 || res.statusCode === 429));
        return;
      }
      resolve(socket);
    });
    req.on("timeout", () => req.destroy(new FetchError("Proxy timeout", "TIMEOUT", true)));
    req.on("error", (e) => reject(e instanceof FetchError ? e : new FetchError(e.message, "NETWORK", true)));
    req.end();
  });
}

function decode(body: Buffer, encoding: string | undefined): Buffer {
  const opts = { maxOutputLength: COLLECTOR.http.maxDecompressedBytes };
  try {
    switch ((encoding ?? "").trim().toLowerCase()) {
      case "gzip":
      case "x-gzip":
        return zlib.gunzipSync(body, opts);
      case "deflate":
        return zlib.inflateSync(body, opts);
      case "br":
        return zlib.brotliDecompressSync(body, opts);
      default:
        return body;
    }
  } catch (err) {
    if (err instanceof RangeError || (err as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") {
      throw new FetchError("Réponse décompressée trop volumineuse", "TOO_LARGE", false);
    }
    throw new FetchError(`Décompression impossible : ${(err as Error).message}`, "NETWORK", false);
  }
}

function charsetOf(contentType: string | undefined, body: Buffer): string {
  const fromHeader = contentType?.match(/charset=["']?([\w-]+)/i)?.[1];
  if (fromHeader) return fromHeader.toLowerCase();
  const head = body.subarray(0, 2048).toString("latin1");
  return head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1]?.toLowerCase() ?? "utf-8";
}

function toText(body: Buffer, contentType: string | undefined): string {
  const charset = charsetOf(contentType, body);
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}

async function once(url: URL, opts: FetchOptions): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
  const timeoutMs = opts.timeoutMs ?? COLLECTOR.http.timeoutMs;
  const maxBytes = opts.maxBytes ?? COLLECTOR.http.maxBytes;
  const isHttps = url.protocol === "https:";
  const port = Number(url.port || (isHttps ? 443 : 80));
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const proxy = noProxy(host) ? null : proxyUrl();

  let createConnection: (() => Socket) | undefined;
  // Sockets this function opened itself: the HTTP client listens to them only while a request
  // uses them, so they keep an error listener for their whole life and are closed when we are done.
  const owned: Socket[] = [];
  if (proxy) {
    await checkResolvable(host);
    const raw = await openTunnel(proxy, host, port, timeoutMs);
    const socket = isHttps ? tls.connect({ socket: raw, servername: host }) : raw;
    for (const s of new Set([raw, socket])) {
      s.on("error", () => {}); // reported through the request while it runs; ignored after
      owned.push(s);
    }
    createConnection = () => socket;
  }
  const release = () => {
    for (const s of owned) s.destroy();
  };

  const headers: Record<string, string> = {
    "user-agent": COLLECTOR.userAgent(),
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.9,*/*;q=0.5",
    "accept-language": "fr-MA,fr;q=0.9,ar;q=0.8,en;q=0.6",
    "accept-encoding": "gzip, deflate, br",
    ...(opts.headers ?? {}),
  };
  if (opts.body) headers["content-length"] = String(Buffer.byteLength(opts.body));

  return new Promise((resolve, reject) => {
    const mod = isHttps ? https : http;
    let settled = false;
    const fail = (e: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      release();
      reject(e);
    };
    const req = mod.request(
      {
        protocol: url.protocol,
        hostname: host,
        port,
        path: `${url.pathname}${url.search}`,
        method: opts.method ?? "GET",
        headers,
        servername: isHttps && !/^[\d.:]+$/.test(host) ? host : undefined,
        // With `agent: false` Node builds a throwaway Agent that ignores `createConnection` and
        // dials the host itself, so the tunnel must be passed with no agent at all.
        ...(createConnection ? { createConnection } : { lookup: safeLookup, agent: false }),
      } as https.RequestOptions,
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            req.destroy();
            fail(new FetchError(`Réponse trop volumineuse (> ${maxBytes} octets)`, "TOO_LARGE", false));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          release();
          try {
            const flat: Record<string, string> = {};
            for (const [k, v] of Object.entries(res.headers)) if (v != null) flat[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v);
            const body = decode(Buffer.concat(chunks), flat["content-encoding"]);
            resolve({ status: res.statusCode ?? 0, headers: flat, body });
          } catch (e) {
            reject(e);
          }
        });
        res.on("error", (e) => fail(new FetchError(e.message, "NETWORK", true)));
      },
    );
    const timer = setTimeout(() => {
      req.destroy();
      fail(new FetchError(`Délai dépassé (${timeoutMs} ms)`, "TIMEOUT", true));
    }, timeoutMs);
    req.on("error", (e) => {
      if (e instanceof BlockedUrlError) return fail(new FetchError(e.message, "BLOCKED_URL", false));
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "ENOTFOUND" || code === "EAI_AGAIN") return fail(new FetchError(`DNS : ${host} introuvable`, "DNS", code === "EAI_AGAIN"));
      fail(new FetchError(e.message, "NETWORK", true));
    });
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

/** Fetches a URL with SSRF checks on every hop, manual redirects, size and time limits. */
export async function safeFetch(input: string | URL, opts: FetchOptions = {}): Promise<FetchResult> {
  let url: URL;
  try {
    url = assertSafeUrl(input);
  } catch (e) {
    throw new FetchError((e as Error).message, "BLOCKED_URL", false);
  }
  const maxRedirects = opts.maxRedirects ?? COLLECTOR.http.maxRedirects;
  const redirects: string[] = [];
  for (let hop = 0; ; hop++) {
    const res = await once(url, opts);
    const location = res.headers.location;
    if (res.status >= 300 && res.status < 400 && location && res.status !== 304) {
      if (hop >= maxRedirects) throw new FetchError("Trop de redirections", "TOO_MANY_REDIRECTS", false);
      let next: URL;
      try {
        next = assertSafeUrl(new URL(location, url));
      } catch (e) {
        throw new FetchError((e as Error).message, "BLOCKED_URL", false);
      }
      if (opts.allowRedirect && !opts.allowRedirect(next)) {
        throw new FetchError(`Redirection hors du périmètre de la source : ${next.host}`, "BLOCKED_URL", false);
      }
      redirects.push(next.toString());
      url = next;
      if (res.status === 303) opts = { ...opts, method: "GET", body: undefined };
      continue;
    }
    const contentType = res.headers["content-type"];
    return {
      url: url.toString(),
      status: res.status,
      headers: res.headers,
      body: res.body,
      text: () => toText(res.body, contentType),
      redirects,
    };
  }
}

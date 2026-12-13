// Pictures and screenshots kept by the discovery agent. Everything collected is
// untrusted: a file is accepted only if its bytes are a JPEG, PNG or WebP image (never
// SVG or anything a browser could run), within size and pixel limits. When sharp is
// available (it ships with Next.js), the image is decoded and re-encoded as WebP, which
// drops its metadata (EXIF, GPS position) and anything hidden after the image data, and
// a thumbnail is made. Bytes live in MediaBlob, private: routes decide who sees them.

import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";
export type Sniffed = { mime: ImageMime; width: number | null; height: number | null };

export const MEDIA_LIMITS = {
  /** An upload or a download larger than this is refused (Vercel allows 4.5 MB request bodies). */
  maxInputBytes: 4 * 1024 * 1024,
  /** Decompression-bomb guard. */
  maxPixels: 40_000_000,
  /** Longest side kept after re-encoding. */
  maxSide: 2400,
  thumbSide: 480,
  /** Total stored media, all kinds together (MEDIA_MAX_TOTAL_MB, default 300 MB). */
  maxTotalBytes: (Number(process.env.MEDIA_MAX_TOTAL_MB) > 0 ? Number(process.env.MEDIA_MAX_TOTAL_MB) : 300) * 1024 * 1024,
} as const;

export class MediaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MediaError";
  }
}

/** Identifies the image format from its bytes, and its dimensions when the header gives them. */
export function sniffImage(buf: Uint8Array): Sniffed | null {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) {
    return { mime: "image/png", width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = b.readUInt16BE(i + 2);
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) return { mime: "image/jpeg", height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      if (len < 2) break;
      i += 2 + len;
    }
    return { mime: "image/jpeg", width: null, height: null };
  }
  if (b.length >= 30 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const chunk = b.toString("ascii", 12, 16);
    if (chunk === "VP8X") return { mime: "image/webp", width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (chunk === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      return { mime: "image/webp", width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === "VP8L" && b[20] === 0x2f) {
      const bits = b.readUInt32LE(21);
      return { mime: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    return { mime: "image/webp", width: null, height: null };
  }
  return null;
}

type Encoded = { data: Buffer; mime: ImageMime; width: number | null; height: number | null };
export type PreparedImage = Encoded & { sha256: string; thumb: Encoded | null; reencoded: boolean };

type SharpFn = (typeof import("sharp"))["default"];
let sharpModule: SharpFn | null | undefined;

async function loadSharp(): Promise<SharpFn | null> {
  if (sharpModule !== undefined) return sharpModule;
  try {
    sharpModule = (await import("sharp")).default;
  } catch {
    sharpModule = null;
  }
  return sharpModule;
}

/** Validates an image and prepares what is stored. Throws MediaError with a reason a person can read. */
export async function prepareImage(input: Uint8Array): Promise<PreparedImage> {
  if (input.byteLength === 0) throw new MediaError("Fichier vide.");
  if (input.byteLength > MEDIA_LIMITS.maxInputBytes) throw new MediaError("Image trop lourde (4 Mo au plus).");
  const sniffed = sniffImage(input);
  if (!sniffed) throw new MediaError("Format non accepté : JPEG, PNG ou WebP uniquement.");
  if (sniffed.width && sniffed.height && sniffed.width * sniffed.height > MEDIA_LIMITS.maxPixels) {
    throw new MediaError("Image trop grande (40 mégapixels au plus).");
  }
  const original = Buffer.from(input);
  const sharp = await loadSharp();
  if (!sharp) {
    return { data: original, ...sniffed, sha256: sha256(original), thumb: null, reencoded: false };
  }
  try {
    const base = sharp(original, { limitInputPixels: MEDIA_LIMITS.maxPixels, failOn: "error" }).rotate();
    const main = await base
      .clone()
      .resize({ width: MEDIA_LIMITS.maxSide, height: MEDIA_LIMITS.maxSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await base
      .clone()
      .resize({ width: MEDIA_LIMITS.thumbSide, height: MEDIA_LIMITS.thumbSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 70 })
      .toBuffer({ resolveWithObject: true });
    return {
      data: main.data,
      mime: "image/webp",
      width: main.info.width,
      height: main.info.height,
      sha256: sha256(main.data),
      thumb: { data: thumb.data, mime: "image/webp", width: thumb.info.width, height: thumb.info.height },
      reencoded: true,
    };
  } catch {
    throw new MediaError("Image illisible ou corrompue.");
  }
}

export function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** Bytes of all stored media. */
export async function mediaUsageBytes(): Promise<number> {
  const r = await prisma.mediaBlob.aggregate({ _sum: { bytes: true } });
  return r._sum.bytes ?? 0;
}

async function storeEncoded(e: Encoded, digest: string, createdById: string | null): Promise<string> {
  const existing = await prisma.mediaBlob.findUnique({ where: { sha256: digest }, select: { id: true } });
  if (existing) return existing.id;
  const row = await prisma.mediaBlob.create({
    data: { sha256: digest, mimeType: e.mime, bytes: e.data.byteLength, width: e.width, height: e.height, data: new Uint8Array(e.data), createdById },
    select: { id: true },
  });
  return row.id;
}

export type StoredImage = { blobId: string; thumbBlobId: string | null; sha256: string; mime: ImageMime; bytes: number; width: number | null; height: number | null };

/** Stores a prepared image (identical files are stored once) within the total quota. */
export async function storeImage(input: Uint8Array, createdById: string | null): Promise<StoredImage> {
  const img = await prepareImage(input);
  const extra = img.data.byteLength + (img.thumb?.data.byteLength ?? 0);
  if ((await mediaUsageBytes()) + extra > MEDIA_LIMITS.maxTotalBytes) {
    throw new MediaError("Espace de stockage des médias plein (MEDIA_MAX_TOTAL_MB) : supprimez des médias ou augmentez la limite.");
  }
  const blobId = await storeEncoded(img, img.sha256, createdById);
  const thumbBlobId = img.thumb ? await storeEncoded(img.thumb, sha256(img.thumb.data), createdById) : null;
  return { blobId, thumbBlobId, sha256: img.sha256, mime: img.mime, bytes: img.data.byteLength, width: img.width, height: img.height };
}

/** Headers for serving stored bytes: the type is the validated one, nothing is sniffed or run. */
export function mediaHeaders(mime: string, cache: "private" | "public"): HeadersInit {
  const safe = mime === "image/jpeg" || mime === "image/png" || mime === "image/webp" ? mime : "application/octet-stream";
  return {
    "Content-Type": safe,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition": "inline",
    "Cache-Control": cache === "private" ? "private, no-store" : "public, max-age=3600",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
}

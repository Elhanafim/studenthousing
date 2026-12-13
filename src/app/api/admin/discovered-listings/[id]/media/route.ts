// Upload of a screenshot or a photo for one advertisement, by an administrator.
// A screenshot is private documentation, never shown on the public site. A photo is
// private too, unless the administrator records the permission that allows it.
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit } from "@/lib/rate-limit";
import { MEDIA_LIMITS, MediaError, storeImage } from "@/lib/collector/media";
import { cleanText } from "@/lib/collector/normalize/text";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: 403 });
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return NextResponse.json({ error: "Annonce introuvable." }, { status: 404 });
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MEDIA_LIMITS.maxInputBytes + 64 * 1024) return NextResponse.json({ error: "Fichier trop lourd (4 Mo au plus)." }, { status: 413 });
  if (!(await consumeRateLimit(`upload:${guard.userId}`, 120, 3_600_000))) {
    return NextResponse.json({ error: "Trop de fichiers envoyés en une heure." }, { status: 429 });
  }
  const listing = await prisma.externalListing.findUnique({ where: { id }, select: { id: true, canonicalUrl: true } });
  if (!listing) return NextResponse.json({ error: "Annonce introuvable." }, { status: 404 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Envoi illisible." }, { status: 400 });
  }
  const file = form.get("file");
  const kind = form.get("kind") === "photo" ? "photo" : "screenshot";
  if (!(file instanceof File)) return NextResponse.json({ error: "Aucun fichier." }, { status: 400 });
  if (file.size > MEDIA_LIMITS.maxInputBytes) return NextResponse.json({ error: "Fichier trop lourd (4 Mo au plus)." }, { status: 413 });
  const note = cleanText(form.get("note"), 300);
  const basis = cleanText(form.get("permissionBasis"), 300);
  const allow = kind === "photo" && form.get("reuseAllowed") === "on";
  if (allow && (!basis || basis.length < 10)) {
    return NextResponse.json({ error: "Indiquez l'autorisation qui permet de publier cette photo (accord, date, personne)." }, { status: 400 });
  }

  let stored;
  try {
    stored = await storeImage(new Uint8Array(await file.arrayBuffer()), guard.userId);
  } catch (e) {
    if (e instanceof MediaError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }

  if (kind === "screenshot") {
    await prisma.listingScreenshot.upsert({
      where: { listingId_blobId: { listingId: id, blobId: stored.blobId } },
      create: { listingId: id, blobId: stored.blobId, method: "ADMIN_UPLOAD", pageUrl: listing.canonicalUrl, note, capturedById: guard.userId },
      update: { note },
    });
  } else {
    const order = await prisma.externalListingImage.count({ where: { listingId: id } });
    await prisma.externalListingImage.upsert({
      where: { listingId_url: { listingId: id, url: `upload:${stored.sha256}` } },
      create: {
        listingId: id, url: `upload:${stored.sha256}`, origin: "ADMIN_UPLOAD", order, status: "OK", checkedAt: new Date(),
        blobId: stored.blobId, thumbBlobId: stored.thumbBlobId, sha256: stored.sha256, mimeType: stored.mime, bytes: stored.bytes,
        width: stored.width, height: stored.height, attribution: note, reuseAllowed: allow, permissionBasis: allow ? basis : null, collectedById: guard.userId,
      },
      update: {},
    });
    const imageCount = await prisma.externalListingImage.count({ where: { listingId: id } });
    await prisma.externalListing.update({ where: { id }, data: { imageCount } });
  }
  await prisma.adminReview.create({
    data: { entityType: "EXTERNAL_LISTING", entityId: id, action: kind === "photo" ? "UPLOAD_PHOTO" : "UPLOAD_SCREENSHOT", reviewerId: guard.userId, note: basis ?? note },
  });
  revalidatePath(`/admin/discovered-listings/${id}`);
  return NextResponse.json({ ok: kind === "photo" ? (allow ? "Photo ajoutée et autorisée à l'affichage." : "Photo ajoutée (privée).") : "Capture ajoutée (privée)." });
}

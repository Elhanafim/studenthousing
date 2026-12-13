// Public photos of published advertisements, and only those whose reuse is authorised:
// the photo is marked reuseAllowed (source policy or a recorded permission), the
// advertisement is published as a full listing and still shown on the public pages.
// Screenshots are never served here.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { mediaHeaders } from "@/lib/collector/media";
import { publicExternalWhere } from "@/lib/queries/externalListings";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ imageId: string }> }) {
  const { imageId } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(imageId)) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const thumb = new URL(request.url).searchParams.get("size") === "thumb";
  const img = await prisma.externalListingImage.findFirst({
    where: {
      id: imageId,
      reuseAllowed: true,
      status: { not: "BROKEN" },
      listing: { AND: [publicExternalWhere({}), { publicationMode: "FULL_LISTING" }] },
    },
    select: { blob: { select: { data: true, mimeType: true } }, thumbBlob: { select: { data: true, mimeType: true } } },
  });
  const blob = thumb ? (img?.thumbBlob ?? img?.blob) : img?.blob;
  if (!blob) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return new Response(Buffer.from(blob.data), { headers: mediaHeaders(blob.mimeType, "public") });
}

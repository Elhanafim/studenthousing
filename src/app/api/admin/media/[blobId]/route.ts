// Private media (screenshots, collected and uploaded photos) for administrators only.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { mediaHeaders } from "@/lib/collector/media";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ blobId: string }> }) {
  const guard = await requireAdmin();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: 403 });
  const { blobId } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(blobId)) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const blob = await prisma.mediaBlob.findUnique({ where: { id: blobId }, select: { data: true, mimeType: true } });
  if (!blob) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return new Response(Buffer.from(blob.data), { headers: mediaHeaders(blob.mimeType, "private") });
}

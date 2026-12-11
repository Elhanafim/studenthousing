// Every run re-checks the source's compliance: a source deactivated or downgraded
// since the job was queued is never collected.

import type { HousingSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { adapterExists, getAdapter } from "../adapters";
import type { SourceAdapter } from "../adapters/types";
import { evaluateCompliance } from "../compliance";
import { PermanentError } from "./types";

export async function requireRunnableSource(sourceId: string | null): Promise<{ source: HousingSource; adapter: SourceAdapter }> {
  if (!sourceId) throw new PermanentError("Tâche sans source");
  const source = await prisma.housingSource.findUnique({ where: { id: sourceId } });
  if (!source) throw new PermanentError("Source introuvable");
  if (!source.isActive) throw new PermanentError(`Source « ${source.name} » inactive`);
  if (source.complianceDecision !== "APPROVED") throw new PermanentError(`Source « ${source.name} » non approuvée (${source.complianceDecision})`);
  const check = evaluateCompliance(source, adapterExists);
  if (check.decision !== "APPROVED") {
    // The recorded review no longer supports collection: deactivate, and say why.
    await prisma.$transaction([
      prisma.housingSource.update({
        where: { id: source.id },
        data: { isActive: false, complianceDecision: check.decision, complianceReason: check.reasons.join(" ") },
      }),
      prisma.sourcePermission.create({
        data: { sourceId: source.id, kind: "DECISION", status: check.decision, notes: `Désactivée automatiquement : ${check.reasons.join(" ")}`, reviewedBy: "system" },
      }),
    ]);
    throw new PermanentError(`Source désactivée : ${check.reasons.join(" ")}`);
  }
  const adapter = getAdapter(source.adapterKey);
  if (!adapter) throw new PermanentError(`Adaptateur « ${source.adapterKey} » inconnu`);
  if (adapter.configSchema) {
    const cfg = adapter.configSchema.safeParse(source.config ?? {});
    if (!cfg.success) throw new PermanentError(`Configuration de la source invalide : ${cfg.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  }
  return { source, adapter };
}

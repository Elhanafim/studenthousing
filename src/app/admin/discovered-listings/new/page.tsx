import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { submitListingUrl } from "@/lib/actions/discovery";
import { ActionForm } from "@/components/admin/ActionControls";
import { PageTitle, SectionCard } from "@/components/admin/ui";
import { HOUSING_TYPE } from "@/components/admin/collector/labels";
import DiscoveryShell from "@/components/admin/discovery/Shell";
import { DISCOVERY_BASE } from "@/components/admin/discovery/DraftCard";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function NewDiscoveredListingPage() {
  const cities = await prisma.city.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
  return (
    <DiscoveryShell active="discovered">
      <Link href={DISCOVERY_BASE} className="text-xs text-ink-soft hover:text-ink">← Annonces découvertes</Link>
      <PageTitle><span className="block mt-2">Ajouter une annonce trouvée</span></PageTitle>

      <SectionCard title="Comment l'annonce est traitée">
        <ul className="text-sm text-ink space-y-2 list-disc pl-5">
          <li>Collez l&apos;adresse d&apos;une annonce publique : Avito, Mubawab, une page Facebook ou Instagram publique, le site d&apos;une agence ou d&apos;une résidence…</li>
          <li>Si le site est une source approuvée, l&apos;agent lit la page (robots.txt et rythme de la source respectés).</li>
          <li>Sinon, l&apos;agent ne contacte pas le site : le brouillon contient les faits que vous saisissez après les avoir lus sur l&apos;annonce. Vous pourrez ajouter votre propre capture d&apos;écran, qui restera privée.</li>
          <li>Ne saisissez pas les coordonnées d&apos;un particulier : seules celles qu&apos;une agence ou une résidence publie pour ses demandes sont conservées.</li>
          <li>Avec la publication automatique, le brouillon est publié s&apos;il passe les contrôles (une ville est nécessaire) ; sinon il attend votre décision.</li>
        </ul>
      </SectionCard>

      <SectionCard title="Annonce">
        <ActionForm action={submitListingUrl} submitLabel="Enregistrer le brouillon" className="grid gap-4 md:grid-cols-4">
          <label className="block md:col-span-4">
            <span className="field-label">Adresse de l&apos;annonce d&apos;origine</span>
            <input name="url" type="url" required maxLength={2000} className="field" placeholder="https://…" />
          </label>
          <label className="block md:col-span-4">
            <span className="field-label">Titre (facultatif si l&apos;agent peut lire la page)</span>
            <input name="title" className="field" maxLength={200} />
          </label>
          <label className="block">
            <span className="field-label">Type</span>
            <select name="type" className="field" defaultValue="">
              <option value="">Non précisé</option>
              {Object.entries(HOUSING_TYPE).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Loyer mensuel (MAD)</span>
            <input name="priceMonthly" type="number" min={100} max={100000} className="field" />
          </label>
          <label className="block">
            <span className="field-label">Ville</span>
            <select name="cityId" className="field" defaultValue="">
              <option value="">Non précisée</option>
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="field-label">Quartier</span>
            <input name="neighborhoodName" className="field" maxLength={120} />
          </label>
          <label className="block">
            <span className="field-label">Publiée à la source le</span>
            <input name="publishedAt" type="date" className="field" />
          </label>
          <label className="block">
            <span className="field-label">Disponible à partir du</span>
            <input name="availableFrom" type="date" className="field" />
          </label>
          <label className="block">
            <span className="field-label">Meublé</span>
            <select name="furnished" className="field" defaultValue="">
              <option value="">Non précisé</option>
              <option value="yes">Oui</option>
              <option value="no">Non</option>
            </select>
          </label>
          <label className="block">
            <span className="field-label">Caution (MAD)</span>
            <input name="deposit" type="number" min={0} className="field" />
          </label>
          <label className="flex items-center gap-3 text-sm text-ink md:col-span-4">
            <input type="checkbox" name="isColocation" className="h-5 w-5 accent-terracotta" />
            Colocation
          </label>
          <label className="flex items-center gap-3 text-sm text-ink md:col-span-4">
            <input type="checkbox" name="isBusinessContact" className="h-5 w-5 accent-terracotta" />
            Annonce d&apos;une agence ou d&apos;une résidence qui publie ses coordonnées pour les demandes
          </label>
          <label className="block">
            <span className="field-label">Nom de l&apos;agence ou de la résidence</span>
            <input name="contactName" className="field" maxLength={120} />
          </label>
          <label className="block">
            <span className="field-label">Téléphone professionnel</span>
            <input name="contactPhone" className="field" maxLength={40} />
          </label>
          <label className="block">
            <span className="field-label">Courriel professionnel</span>
            <input name="contactEmail" type="email" className="field" maxLength={200} />
          </label>
          <label className="block">
            <span className="field-label">Page de réservation officielle</span>
            <input name="bookingUrl" type="url" className="field" maxLength={500} />
          </label>
          <label className="flex items-center gap-3 text-sm text-ink md:col-span-4">
            <input type="checkbox" name="factsChecked" className="h-5 w-5 accent-terracotta" />
            J&apos;ai lu ces informations sur l&apos;annonce d&apos;origine
          </label>
        </ActionForm>
      </SectionCard>
    </DiscoveryShell>
  );
}

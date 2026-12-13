import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, ExternalLink, Globe, Mail, MapPin, Phone } from "lucide-react";
import {
  AVAILABILITY_LABEL,
  FACILITY_LABEL,
  GENDER_LABEL,
  RESIDENCE_KIND_LABEL,
  RESIDENCE_VERIFICATION_LABEL,
  STUDENT_CLASS_LABEL,
} from "@/lib/collector/labels";
import { formatMAD } from "@/lib/listingFormat";
import { findResidence, lowestPrice } from "@/lib/queries/residences";

export const dynamic = "force-dynamic";

const fmt = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Casablanca" });

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const r = await findResidence(slug);
  if (!r) return { title: "Résidence introuvable" };
  return {
    title: `${r.name}${r.city ? ` — ${r.city.name}` : ""}`,
    description: `${RESIDENCE_KIND_LABEL[r.kind]}${r.city ? ` à ${r.city.name}` : ""} : chambres, tarifs publiés, équipements et contact.`,
    // Shown before review, but not offered to search engines until approved.
    ...(r.reviewStatus === "APPROVED" ? {} : { robots: { index: false, follow: true } }),
  };
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card-raised scroll-mt-36 p-6 sm:p-8">
      <h2 className="mb-6 text-xl font-medium">{title}</h2>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid gap-x-8 gap-y-2 text-[15px] sm:grid-cols-2">
      {rows.map((d) => (
        <div key={d.label} className="flex justify-between gap-4 border-b border-line-soft py-2">
          <dt className="text-ink-soft">{d.label}</dt>
          <dd className="text-right">{d.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const yesNo = (v: boolean | null) => (v == null ? "Non précisé" : v ? "Oui" : "Non");

export default async function ResidencePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await findResidence(slug);
  if (!r) notFound();

  const place = [r.address, r.neighborhoodName, r.city?.name].filter(Boolean).join(", ");
  const verified = r.verificationStatus === "ADMIN_VERIFIED" || r.verificationStatus === "PROVIDER_CONFIRMED";
  const fromOsm = !!r.osmId || r.sourceRefs.some((s) => s.url?.startsWith("https://www.openstreetmap.org/"));
  const price = lowestPrice(r);
  const facts = [
    RESIDENCE_KIND_LABEL[r.kind],
    r.capacityBeds ? `${r.capacityBeds.toLocaleString("fr-FR")} lits` : null,
    price != null ? `dès ${formatMAD(price)}/mois` : null,
  ].filter(Boolean);

  const about: ({ label: string; value: React.ReactNode } | null)[] = [
    { label: "Public", value: STUDENT_CLASS_LABEL[r.studentClassification] },
    r.genderPolicy !== "NOT_SPECIFIED"
      ? {
          label: "Accueil",
          value: r.genderPolicySource ? (
            <>
              {GENDER_LABEL[r.genderPolicy]} ·{" "}
              <a href={r.genderPolicySource} target="_blank" rel="noopener noreferrer nofollow" className="link-underline">
                source
              </a>
            </>
          ) : (
            GENDER_LABEL[r.genderPolicy]
          ),
        }
      : { label: "Accueil", value: "Non précisé par l'établissement" },
    r.furnishing ? { label: "Ameublement", value: r.furnishing } : null,
    r.nearestUniversity
      ? {
          label: "Université la plus proche",
          value: `${r.nearestUniversity.name}${r.distanceToUniversityM != null ? ` (${(r.distanceToUniversityM / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km)` : ""}`,
        }
      : null,
    { label: "Région", value: r.region?.name ?? "Non précisée" },
  ];
  const aboutRows = about.filter((d): d is { label: string; value: React.ReactNode } => !!d);

  return (
    <div className="bg-white">
      <div className="container-page pb-20 pt-6">
        <Link href="/residences" className="mb-4 inline-flex items-center gap-2 text-[15px] font-normal hover:underline hover:underline-offset-4">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voir toutes les résidences
        </Link>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] xl:gap-10">
          <div className="min-w-0 space-y-8">
            <header className="px-1 pt-2 sm:px-6">
              <h1 className="text-2xl font-light leading-snug sm:text-[26px]">{r.name}</h1>
              {r.nameAr && r.nameAr !== r.name && (
                <p lang="ar" dir="rtl" className="mt-1 text-lg text-ink-soft">
                  {r.nameAr}
                </p>
              )}
              <p className="mt-2 text-lg text-ink">
                {facts.map((f, i) => (
                  <span key={i}>
                    {i > 0 && <span className="mx-1.5" aria-hidden="true">·</span>}
                    {f}
                  </span>
                ))}
              </p>
              {place && (
                <p className="mt-1 flex items-center gap-1.5 text-[15px] text-ink-soft">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {place}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {verified && <span className="tag tag-mint">Vérifiée</span>}
                {r.genderPolicy !== "NOT_SPECIFIED" && <span className="tag tag-sky">{GENDER_LABEL[r.genderPolicy]}</span>}
              </div>
            </header>

            <Section id="apercu" title="L'établissement">
              <Rows rows={aboutRows} />
              {r.description && <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed">{r.description}</p>}
            </Section>

            <Section id="chambres" title="Chambres et tarifs">
              {r.roomTypes.length === 0 ? (
                <p className="text-[15px] text-ink-soft">L&apos;établissement ne publie pas encore ses chambres ni ses tarifs.</p>
              ) : (
                <ul className="space-y-6">
                  {r.roomTypes.map((t) => {
                    const p = t.prices[0];
                    return (
                      <li key={t.id} className="border-b border-line-soft pb-6 last:border-0 last:pb-0">
                        <h3 className="text-[17px] font-normal">{t.name}</h3>
                        {t.description && <p className="mt-1 text-[15px] text-ink-soft">{t.description}</p>}
                        <Rows
                          rows={[
                            { label: "Loyer", value: p?.monthlyPrice != null ? `${formatMAD(p.monthlyPrice)}/mois` : "Non publié" },
                            ...(p?.deposit != null ? [{ label: "Caution", value: formatMAD(p.deposit) }] : []),
                            { label: "Charges comprises", value: yesNo(p?.utilitiesIncluded ?? null) },
                            ...(t.sizeM2 ? [{ label: "Surface", value: `${t.sizeM2} m²` }] : []),
                            ...(t.capacity ? [{ label: "Occupants", value: String(t.capacity) }] : []),
                            { label: "Salle de bain privée", value: yesNo(t.privateBathroom) },
                            ...(p?.contractMonths ? [{ label: "Contrat", value: `${p.contractMonths} mois` }] : []),
                            ...(p?.academicYear ? [{ label: "Année", value: p.academicYear }] : []),
                          ]}
                        />
                        {p && (
                          <p className="mt-2 text-xs text-ink-soft">
                            Tarif relevé le {fmt(p.observedAt)}
                            {p.sourceUrl && (
                              <>
                                {" "}
                                sur{" "}
                                <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="link-underline">
                                  le site de l&apos;établissement
                                </a>
                              </>
                            )}
                            .
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>

            <Section id="equipements" title="Équipements">
              {r.facilities.length === 0 ? (
                <p className="text-[15px] text-ink-soft">Aucun équipement publié.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {r.facilities.map((f) => (
                    <li key={f} className="chip">
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {FACILITY_LABEL[f] ?? f}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section id="disponibilite" title="Disponibilité">
              {r.availability.length === 0 ? (
                <p className="text-[15px] text-ink-soft">Aucune information de disponibilité publiée. Contactez l&apos;établissement.</p>
              ) : (
                <ul className="space-y-3 text-[15px]">
                  {r.availability.map((a, i) => (
                    <li key={i}>
                      <span className="font-medium">{AVAILABILITY_LABEL[a.status]}</span>
                      {a.roomType && ` — ${a.roomType.name}`}
                      {a.academicYear && ` (${a.academicYear})`}
                      <span className="block text-xs text-ink-soft">
                        Relevé le {fmt(a.verifiedAt)}
                        {a.note ? ` : ${a.note}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {r.applicationProcedure && (
                <>
                  <h3 className="mb-3 mt-8 text-[17px] font-normal">Comment candidater</h3>
                  <p className="whitespace-pre-line text-[15px] leading-relaxed">{r.applicationProcedure}</p>
                </>
              )}
            </Section>
          </div>

          <aside className="space-y-6 lg:sticky lg:top-[96px] lg:self-start">
            <div className="card-raised p-6">
              <h2 className="mb-4 text-xl font-medium">Contacter l&apos;établissement</h2>
              {r.website || r.bookingUrl || r.email || r.phone ? (
                <ul className="space-y-3 text-[15px]">
                  {r.bookingUrl && (
                    <li>
                      <a href={r.bookingUrl} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-primary w-full">
                        Réserver sur le site de l&apos;établissement
                      </a>
                    </li>
                  )}
                  {r.website && (
                    <li className="flex items-center gap-2">
                      <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <a href={r.website} target="_blank" rel="noopener noreferrer nofollow" className="link-underline truncate">
                        {r.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                      </a>
                    </li>
                  )}
                  {r.email && (
                    <li className="flex items-center gap-2">
                      <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <a href={`mailto:${r.email}`} className="link-underline truncate">{r.email}</a>
                    </li>
                  )}
                  {r.phone && (
                    <li className="flex items-center gap-2">
                      <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className="link-underline">{r.phone}</a>
                    </li>
                  )}
                </ul>
              ) : (
                <p className="text-[15px] text-ink-soft">L&apos;établissement ne publie pas de coordonnées.</p>
              )}
              <p className="mt-5 text-xs text-ink-soft">
                Bayt-Talib ne gère pas les réservations des résidences : vérifiez toujours les conditions auprès de
                l&apos;établissement.
              </p>
            </div>

            <div className="card-outline p-6 text-[15px]">
              <h2 className="mb-3 text-[17px] font-normal">D&apos;où viennent ces informations</h2>
              <p className="text-ink-soft">
                {RESIDENCE_VERIFICATION_LABEL[r.verificationStatus]}
                {r.lastVerifiedAt ? `, le ${fmt(r.lastVerifiedAt)}` : ""}.
              </p>
              <ul className="mt-3 space-y-2">
                {r.sourceRefs.map((s, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="link-underline">
                        {s.source.name}
                      </a>
                    ) : (
                      <span>{s.source.name}</span>
                    )}
                  </li>
                ))}
              </ul>
              {fromOsm && <p className="mt-4 text-xs text-ink-soft">© les contributeurs d&apos;OpenStreetMap, données sous licence ODbL.</p>}
              <Link href="/collecte" className="link-underline mt-3 inline-block text-sm">
                Comment nous collectons
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

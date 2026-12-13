// Classifies an advertisement from its words, in French, English, Arabic and darija.
// Every result is a reading of what the advertisement says; nothing is inferred
// from the price or the photos.

import type { HousingType, Occupancy } from "@prisma/client";
import { fold } from "./text";

type Rule<T> = { value: T; patterns: RegExp[] };

const w = (s: string) => new RegExp(`(?:^| )(?:${s})(?: |$)`);

const TYPE_RULES: Rule<HousingType>[] = [
  { value: "COLIVING", patterns: [w("coliving|co living")] },
  { value: "HOMESTAY", patterns: [w("chez l habitant|chez une famille|en famille|famille d accueil|homestay|host family|عند عائله")] },
  { value: "STUDIO", patterns: [w("studios?|studette|ستوديو|ستيديو|استوديو")] },
  { value: "ROOM", patterns: [w("chambres?|piece|room|rooms|bedroom to rent|غرفه|غرف|بيت للكراء|بيت")] },
  { value: "APARTMENT", patterns: [w("appartements?|appart|apt|apartment|flat|duplex|f2|f3|f4|شقه|شقق|دار")] },
];

const COLOC = [w("colocation|coloc|colocataires?|colocs?|flatshare|shared apartment|roommates?|room mate|colocataire|كراء مشترك|شريك في السكن|مشاركه السكن")];
const SHARED = [w("partagee?s?|shared|double|a partager|chambre double|twin|مشتركه|مشترك")];
const PRIVATE = [w("individuelle?s?|privee?s?|private|single|chambre simple|solo|فرديه|خاصه|مستقله")];
const STUDENT = [w("etudiants?|etudiantes?|students?|student|universit\\w*|campus|fac|faculte|ecole|طلبه|طالب|طالبه|طالبات|جامعه|كليه|الطلبه")];
const NOT_RENT = [w("a vendre|vente|for sale|vendre|للبيع|بيع"), w("location vacances?|vacances|nuitee|par nuit|holiday|airbnb")];
const FURNISHED = [w("meublee?s?|equipee?s?|furnished|مفروشه|مفروش|مجهزه")];
const UNFURNISHED = [w("non meublee?s?|vide|unfurnished|غير مفروشه|غير مفروش|فارغه")];

const AMENITIES: Record<string, RegExp[]> = {
  internet: [w("wifi|wi fi|internet|fibre|fiber|adsl|انترنت|ويفي")],
  heating: [w("chauffage|heating|تدفئه")],
  air_conditioning: [w("climatisation|climatisee?|clim|air conditionne|air conditioning|مكيف|تكييف")],
  kitchen: [w("cuisine|kitchen|coin cuisine|kitchenette|مطبخ")],
  laundry: [w("buanderie|laverie|lave linge|machine a laver|laundry|washing machine|غساله|تصبين")],
  balcony: [w("balcon|terrasse|balcony|terrace|شرفه|تراس")],
  parking: [w("parking|garage|مراب|موقف سيارات")],
  security: [w("securite|gardien|concierge|surveillance|securise|security|guard|حارس|امن")],
  elevator: [w("ascenseur|elevator|lift|مصعد")],
  private_bathroom: [w("salle de bain privee|salle d eau privee|private bathroom|ensuite|حمام خاص")],
  study_room: [w("salle d etude|espace d etude|study room|bibliotheque|قاعه المراجعه")],
  restaurant: [w("restaurant|cantine|cafeteria|restauration|مطعم|مقصف")],
  cleaning: [w("menage|nettoyage|cleaning|housekeeping|تنظيف")],
  // Not the bare word "accessible": "prix accessibles", "accessible en tram".
  accessibility: [w("pmr|mobilite reduite|handicap|handicapes?|handicapees?|fauteuils? roulants?|wheelchair|ذوي الاحتياجات")],
  gym: [w("salle de sport|gym|fitness|قاعه الرياضه")],
};

function any(text: string, patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(text));
}

export type Classification = {
  type: HousingType | null;
  occupancy: Occupancy | null;
  isColocation: boolean;
  furnished: boolean | null;
  amenities: string[];
  studentRelevance: number; // 0–100
  isRental: boolean;
};

export function classify(title: string | null | undefined, description: string | null | undefined, hints: { type?: string | null } = {}): Classification {
  const t = fold(title);
  const all = `${t} ${fold(description)}`;

  let type: HousingType | null = null;
  const hint = fold(hints.type ?? "");
  // The title says what is offered; the description often mentions other rooms.
  for (const rule of TYPE_RULES) if (any(t, rule.patterns) || any(hint, rule.patterns)) { type = rule.value; break; }
  if (!type) for (const rule of TYPE_RULES) if (any(all, rule.patterns)) { type = rule.value; break; }

  const isColocation = any(all, COLOC);
  let occupancy: Occupancy | null = null;
  if (any(all, SHARED) || isColocation) occupancy = "SHARED";
  if (any(t, PRIVATE)) occupancy = "PRIVATE";
  if (!occupancy && (type === "STUDIO" || type === "APARTMENT") && !isColocation) occupancy = "PRIVATE";

  const furnished = any(all, UNFURNISHED) ? false : any(all, FURNISHED) ? true : null;

  const amenities = Object.entries(AMENITIES)
    .filter(([, patterns]) => any(all, patterns))
    .map(([key]) => key);

  let studentRelevance = 0;
  if (any(t, STUDENT)) studentRelevance += 60;
  else if (any(all, STUDENT)) studentRelevance += 40;
  if (isColocation) studentRelevance += 15;
  if (type === "ROOM" || type === "STUDIO" || type === "COLIVING") studentRelevance += 15;
  if (furnished) studentRelevance += 10;

  const isRental = !any(all, NOT_RENT);
  return { type, occupancy, isColocation, furnished, amenities, studentRelevance: Math.min(100, studentRelevance), isRental };
}

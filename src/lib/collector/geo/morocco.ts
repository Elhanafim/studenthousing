// Reference geography: the 12 regions (ISO 3166-2:MA codes, 2015 regionalisation)
// and the cities the platform covers. City names match src/lib/moroccoCities.ts and
// therefore Listing.city. Coordinates: CITY_COORDS in src/lib/geo.ts.

import { CITY_COORDS } from "@/lib/geo";

export type RegionSeed = { code: string; slug: string; name: string; nameAr: string; priority: number };

/** Ordered by the product's coverage priority. */
export const REGIONS: RegionSeed[] = [
  { code: "MA-06", slug: "casablanca-settat", name: "Casablanca-Settat", nameAr: "الدار البيضاء سطات", priority: 1 },
  { code: "MA-04", slug: "rabat-sale-kenitra", name: "Rabat-Salé-Kénitra", nameAr: "الرباط سلا القنيطرة", priority: 2 },
  { code: "MA-03", slug: "fes-meknes", name: "Fès-Meknès", nameAr: "فاس مكناس", priority: 3 },
  { code: "MA-01", slug: "tanger-tetouan-al-hoceima", name: "Tanger-Tétouan-Al Hoceïma", nameAr: "طنجة تطوان الحسيمة", priority: 4 },
  { code: "MA-07", slug: "marrakech-safi", name: "Marrakech-Safi", nameAr: "مراكش آسفي", priority: 5 },
  { code: "MA-09", slug: "souss-massa", name: "Souss-Massa", nameAr: "سوس ماسة", priority: 6 },
  { code: "MA-02", slug: "oriental", name: "Oriental", nameAr: "الشرق", priority: 7 },
  { code: "MA-05", slug: "beni-mellal-khenifra", name: "Béni Mellal-Khénifra", nameAr: "بني ملال خنيفرة", priority: 8 },
  { code: "MA-08", slug: "draa-tafilalet", name: "Drâa-Tafilalet", nameAr: "درعة تافيلالت", priority: 9 },
  { code: "MA-10", slug: "guelmim-oued-noun", name: "Guelmim-Oued Noun", nameAr: "كلميم واد نون", priority: 10 },
  { code: "MA-11", slug: "laayoune-sakia-el-hamra", name: "Laâyoune-Sakia El Hamra", nameAr: "العيون الساقية الحمراء", priority: 11 },
  { code: "MA-12", slug: "dakhla-oued-ed-dahab", name: "Dakhla-Oued Ed-Dahab", nameAr: "الداخلة وادي الذهب", priority: 12 },
];

export type CitySeed = {
  name: string;
  nameAr: string;
  region: string; // region code
  aliases?: string[];
  university?: boolean;
  /** The folded name is also a common word: match it only in a location field. */
  ambiguous?: boolean;
  coords?: [number, number];
};

/** Coordinates from Wikidata (urban commune items), for cities not in src/lib/geo.ts. */

export const CITIES: CitySeed[] = [
  // Casablanca-Settat
  { name: "Casablanca", nameAr: "الدار البيضاء", region: "MA-06", aliases: ["casa", "dar el beida", "dar beida", "anfa"], university: true },
  { name: "Mohammedia", nameAr: "المحمدية", region: "MA-06", university: true },
  { name: "El Jadida", nameAr: "الجديدة", region: "MA-06", aliases: ["jadida"], university: true },
  { name: "Settat", nameAr: "سطات", region: "MA-06", university: true },
  { name: "Berrechid", nameAr: "برشيد", region: "MA-06", university: true },
  { name: "Benslimane", nameAr: "بنسليمان", region: "MA-06", aliases: ["ben slimane"] },
  { name: "Had Soualem", nameAr: "حد السوالم", region: "MA-06" },
  { name: "Bouznika", nameAr: "بوزنيقة", region: "MA-06" },
  { name: "Sidi Bennour", nameAr: "سيدي بنور", region: "MA-06" },
  { name: "Azemmour", nameAr: "أزمور", region: "MA-06" },
  // Rabat-Salé-Kénitra
  { name: "Rabat", nameAr: "الرباط", region: "MA-04", aliases: ["agdal", "souissi"], university: true },
  { name: "Salé", nameAr: "سلا", region: "MA-04", aliases: ["sla"], university: true, ambiguous: true },
  { name: "Kénitra", nameAr: "القنيطرة", region: "MA-04", university: true },
  { name: "Témara", nameAr: "تمارة", region: "MA-04" },
  { name: "Skhirat", nameAr: "الصخيرات", region: "MA-04" },
  { name: "Khémisset", nameAr: "الخميسات", region: "MA-04" },
  { name: "Sidi Kacem", nameAr: "سيدي قاسم", region: "MA-04" },
  { name: "Sidi Slimane", nameAr: "سيدي سليمان", region: "MA-04" },
  { name: "Souk El Arba", nameAr: "سوق الأربعاء", region: "MA-04", aliases: ["souk el arbaa", "souk larbaa", "souk larbaa du gharb"] },
  { name: "Tiflet", nameAr: "تيفلت", region: "MA-04" },
  // Fès-Meknès
  { name: "Fès", nameAr: "فاس", region: "MA-03", aliases: ["fez"], university: true },
  { name: "Meknès", nameAr: "مكناس", region: "MA-03", university: true },
  { name: "Taza", nameAr: "تازة", region: "MA-03", university: true },
  { name: "Ifrane", nameAr: "إفران", region: "MA-03", university: true },
  { name: "Azrou", nameAr: "أزرو", region: "MA-03" },
  { name: "Sefrou", nameAr: "صفرو", region: "MA-03" },
  { name: "El Hajeb", nameAr: "الحاجب", region: "MA-03" },
  { name: "Taounate", nameAr: "تاونات", region: "MA-03" },
  // Tanger-Tétouan-Al Hoceïma
  { name: "Tanger", nameAr: "طنجة", region: "MA-01", aliases: ["tangier", "tangiers", "tanja"], university: true },
  { name: "Tétouan", nameAr: "تطوان", region: "MA-01", aliases: ["tetuan"], university: true },
  { name: "Al Hoceima", nameAr: "الحسيمة", region: "MA-01", aliases: ["hoceima", "al hoceïma"], university: true },
  { name: "Larache", nameAr: "العرائش", region: "MA-01", university: true },
  { name: "Chefchaouen", nameAr: "شفشاون", region: "MA-01", aliases: ["chaouen"] },
  { name: "Asilah", nameAr: "أصيلة", region: "MA-01", aliases: ["assilah"] },
  { name: "Fnideq", nameAr: "الفنيدق", region: "MA-01" },
  { name: "M'diq", nameAr: "المضيق", region: "MA-01", aliases: ["mdiq"] },
  { name: "Martil", nameAr: "مرتيل", region: "MA-01", aliases: ["martel"], university: true },
  { name: "Ouazzane", nameAr: "وزان", region: "MA-01", aliases: ["ouezzane"] },
  // Marrakech-Safi
  { name: "Marrakech", nameAr: "مراكش", region: "MA-07", aliases: ["marrakesh", "marrakch"], university: true },
  { name: "Safi", nameAr: "آسفي", region: "MA-07", university: true },
  { name: "Essaouira", nameAr: "الصويرة", region: "MA-07", aliases: ["mogador"], university: true },
  { name: "Ben Guerir", nameAr: "ابن جرير", region: "MA-07", aliases: ["benguerir"], university: true },
  { name: "Youssoufia", nameAr: "اليوسفية", region: "MA-07" },
  { name: "El Kelaa des Sraghna", nameAr: "قلعة السراغنة", region: "MA-07", aliases: ["kelaa des sraghna", "kelaat sraghna", "kalaat sraghna"], university: true },
  { name: "Chichaoua", nameAr: "شيشاوة", region: "MA-07" },
  // Souss-Massa
  { name: "Agadir", nameAr: "أكادير", region: "MA-09", university: true },
  { name: "Inezgane", nameAr: "إنزكان", region: "MA-09" },
  { name: "Ait Melloul", nameAr: "أيت ملول", region: "MA-09", aliases: ["ait meloul"], university: true },
  { name: "Dcheira El Jihadia", nameAr: "الدشيرة الجهادية", region: "MA-09", aliases: ["dcheira"] },
  { name: "Tiznit", nameAr: "تيزنيت", region: "MA-09" },
  { name: "Taroudant", nameAr: "تارودانت", region: "MA-09", university: true },
  { name: "Tata", nameAr: "طاطا", region: "MA-09", ambiguous: true },
  { name: "Biougra", nameAr: "بيوكرى", region: "MA-09" },
  // Oriental
  { name: "Oujda", nameAr: "وجدة", region: "MA-02", university: true },
  { name: "Nador", nameAr: "الناظور", region: "MA-02", university: true },
  { name: "Berkane", nameAr: "بركان", region: "MA-02" },
  { name: "Taourirt", nameAr: "تاوريرت", region: "MA-02" },
  { name: "Jerada", nameAr: "جرادة", region: "MA-02" },
  { name: "Figuig", nameAr: "فجيج", region: "MA-02" },
  { name: "Guercif", nameAr: "جرسيف", region: "MA-02" },
  { name: "Driouch", nameAr: "الدريوش", region: "MA-02" },
  // Béni Mellal-Khénifra
  { name: "Béni Mellal", nameAr: "بني ملال", region: "MA-05", aliases: ["beni mellal"], university: true },
  { name: "Khouribga", nameAr: "خريبكة", region: "MA-05", university: true },
  { name: "Khénifra", nameAr: "خنيفرة", region: "MA-05" },
  { name: "Fquih Ben Salah", nameAr: "الفقيه بن صالح", region: "MA-05", aliases: ["fkih ben salah", "fqih ben salah"] },
  { name: "Azilal", nameAr: "أزيلال", region: "MA-05" },
  { name: "Kasba Tadla", nameAr: "قصبة تادلة", region: "MA-05" },
  { name: "Oued Zem", nameAr: "وادي زم", region: "MA-05" },
  // Drâa-Tafilalet
  { name: "Errachidia", nameAr: "الرشيدية", region: "MA-08", aliases: ["er rachidia", "rachidia"], university: true },
  { name: "Ouarzazate", nameAr: "ورزازات", region: "MA-08", university: true },
  { name: "Midelt", nameAr: "ميدلت", region: "MA-08" },
  { name: "Tinghir", nameAr: "تنغير", region: "MA-08", aliases: ["tinerhir"] },
  { name: "Zagora", nameAr: "زاكورة", region: "MA-08" },
  { name: "Erfoud", nameAr: "أرفود", region: "MA-08", aliases: ["arfoud"] },
  { name: "Kalaat M'Gouna", nameAr: "قلعة مكونة", region: "MA-08", aliases: ["kelaat mgouna", "kalaat mgouna", "qalaat mgouna"] },
  // Guelmim-Oued Noun
  { name: "Guelmim", nameAr: "كلميم", region: "MA-10", aliases: ["goulimine"], university: true },
  { name: "Tan-Tan", nameAr: "طانطان", region: "MA-10", aliases: ["tantan"] },
  { name: "Sidi Ifni", nameAr: "سيدي إفني", region: "MA-10" },
  { name: "Assa", nameAr: "آسا", region: "MA-10", ambiguous: true },
  // Laâyoune-Sakia El Hamra
  { name: "Laâyoune", nameAr: "العيون", region: "MA-11", aliases: ["laayoune", "layoune", "el aaiun"], university: true },
  { name: "Boujdour", nameAr: "بوجدور", region: "MA-11" },
  { name: "Es-Semara", nameAr: "السمارة", region: "MA-11", aliases: ["smara", "semara"] },
  { name: "Tarfaya", nameAr: "طرفاية", region: "MA-11" },
  // Dakhla-Oued Ed-Dahab
  { name: "Dakhla", nameAr: "الداخلة", region: "MA-12", aliases: ["ad dakhla"], university: true },
];

export function cityCoords(name: string): [number, number] | undefined {
  return CITY_COORDS[name];
}

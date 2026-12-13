// Neighbourhoods where students commonly look for a room, near the main campuses.
// A curated starting list, used to build neighbourhood-level search queries and to
// recognise neighbourhoods in advertisements. Administrators can add more in the
// database (Neighborhood.isStudentArea). City names match geo/morocco.ts.

export type NeighborhoodSeed = { city: string; name: string; nameAr: string; aliases?: string[] };

export const STUDENT_NEIGHBORHOODS: NeighborhoodSeed[] = [
  // Rabat: Université Mohammed V (Agdal, Souissi, Madinat Al Irfane)
  { city: "Rabat", name: "Agdal", nameAr: "أكدال" },
  { city: "Rabat", name: "Hay Riad", nameAr: "حي الرياض", aliases: ["hay ryad", "riad"] },
  { city: "Rabat", name: "Souissi", nameAr: "السويسي" },
  { city: "Rabat", name: "Madinat Al Irfane", nameAr: "مدينة العرفان", aliases: ["al irfane", "irfane"] },
  { city: "Rabat", name: "Océan", nameAr: "المحيط", aliases: ["ocean"] },
  { city: "Rabat", name: "Hassan", nameAr: "حسان" },
  // Casablanca: Université Hassan II (Aïn Chock, Ben M'Sick), business schools
  { city: "Casablanca", name: "Maârif", nameAr: "المعاريف", aliases: ["maarif"] },
  { city: "Casablanca", name: "Aïn Chock", nameAr: "عين الشق", aliases: ["ain chock", "ain chok"] },
  { city: "Casablanca", name: "Ben M'Sick", nameAr: "بن مسيك", aliases: ["ben msik", "ben m sick"] },
  { city: "Casablanca", name: "Oasis", nameAr: "الواحة" },
  { city: "Casablanca", name: "Bourgogne", nameAr: "بورغون" },
  // Fès: Université Sidi Mohamed Ben Abdellah (Dhar El Mehraz, Saïss)
  { city: "Fès", name: "Dhar El Mehraz", nameAr: "ظهر المهراز", aliases: ["dhar mehraz", "dhar el mahraz"] },
  { city: "Fès", name: "Saïss", nameAr: "سايس", aliases: ["saiss"] },
  { city: "Fès", name: "Atlas", nameAr: "أطلس" },
  { city: "Fès", name: "Narjiss", nameAr: "النرجس", aliases: ["narjis"] },
  // Meknès: Université Moulay Ismaïl
  { city: "Meknès", name: "Zitoune", nameAr: "الزيتون", aliases: ["zitoun"] },
  { city: "Meknès", name: "Hamria", nameAr: "حمرية" },
  { city: "Meknès", name: "Marjane", nameAr: "مرجان" },
  // Marrakech: Université Cadi Ayyad (Semlalia, Daoudiate)
  { city: "Marrakech", name: "Guéliz", nameAr: "جليز", aliases: ["gueliz"] },
  { city: "Marrakech", name: "Daoudiate", nameAr: "الداوديات", aliases: ["daoudiat"] },
  { city: "Marrakech", name: "Semlalia", nameAr: "السملالية" },
  { city: "Marrakech", name: "Massira", nameAr: "المسيرة" },
  // Agadir: Université Ibn Zohr
  { city: "Agadir", name: "Hay Dakhla", nameAr: "حي الداخلة", aliases: ["dakhla agadir"] },
  { city: "Agadir", name: "Hay Salam", nameAr: "حي السلام", aliases: ["salam"] },
  { city: "Agadir", name: "Talborjt", nameAr: "تالبرجت" },
  // Tanger: Université Abdelmalek Essaâdi (Tanger campuses)
  { city: "Tanger", name: "Iberia", nameAr: "إيبيريا", aliases: ["iberie"] },
  { city: "Tanger", name: "Malabata", nameAr: "مالاباطا" },
  { city: "Tanger", name: "Boukhalef", nameAr: "بوخالف" },
  { city: "Tanger", name: "Mesnana", nameAr: "مسنانة" },
  // Tétouan: Université Abdelmalek Essaâdi (Mhannech)
  { city: "Tétouan", name: "Mhannech", nameAr: "امهنش", aliases: ["mhanech"] },
];

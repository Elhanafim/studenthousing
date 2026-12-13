/** Approximate city-centre coordinates, used to place a city-level bubble on the map. */
export const CITY_COORDS: Record<string, [number, number]> = {
  Casablanca: [33.5731, -7.5898],
  Rabat: [34.0209, -6.8416],
  "Fès": [34.0331, -5.0003],
  Marrakech: [31.6295, -7.9811],
  Tanger: [35.7595, -5.834],
  Agadir: [30.4278, -9.5981],
  "Meknès": [33.8935, -5.5473],
  Oujda: [34.6814, -1.9086],
  "Kénitra": [34.261, -6.5802],
  "Tétouan": [35.5785, -5.3684],
  "Salé": [34.0531, -6.7985],
  Safi: [32.2994, -9.2372],
  "El Jadida": [33.2316, -8.5007],
  "Béni Mellal": [32.3373, -6.3498],
  Nador: [35.1681, -2.9335],
  Taza: [34.21, -4.01],
  Settat: [33.001, -7.6166],
  Berrechid: [33.2655, -7.5875],
  Khouribga: [32.8811, -6.9063],
  Mohammedia: [33.6866, -7.383],
  "Laâyoune": [27.1253, -13.1625],
  Dakhla: [23.6848, -15.958],
  Guelmim: [28.987, -10.0574],
  Ouarzazate: [30.9335, -6.937],
  Errachidia: [31.9314, -4.4246],
  "Al Hoceima": [35.2517, -3.9372],
  Larache: [35.1932, -6.1557],
  Chefchaouen: [35.1688, -5.2636],
  Asilah: [35.4652, -6.0341],
  Essaouira: [31.5085, -9.7595],
  Ifrane: [33.5228, -5.1106],
  Benslimane: [33.6185, -7.1206],
  "Khémisset": [33.8241, -6.0663],
  Tiznit: [29.6974, -9.7316],
  Taroudant: [30.4703, -8.877],
  Azrou: [33.4344, -5.2213],
  Midelt: [32.6852, -4.7451],
  Tinghir: [31.5147, -5.5328],
  Zagora: [30.3484, -5.8381],
  "Tan-Tan": [28.438, -11.1032],
  "Sidi Kacem": [34.2214, -5.7078],
  "Souk El Arba": [34.6857, -5.9827],
  Fnideq: [35.8494, -5.3575],
  "M'diq": [35.6857, -5.3262],
  Martil: [35.6167, -5.275],
  "Sidi Slimane": [34.2648, -5.9257],
  "Had Soualem": [33.4207, -7.8536],
  Bouznika: [33.7893, -7.1597],
  "Ben Guerir": [32.2359, -7.9542],
  Youssoufia: [32.2463, -8.5294],
  Skhirat: [33.8524, -7.0317],
  "Témara": [33.9287, -6.9063],
  Inezgane: [30.3553, -9.5375],
  "Ait Melloul": [30.3342, -9.4972],
  "Dcheira El Jihadia": [30.3744, -9.5302],
  // Added with the collection engine; coordinates from Wikidata (CC0).
  Ouazzane: [34.7979, -5.5819],
  Berkane: [34.9175, -2.3175],
  Taourirt: [34.41, -2.89],
  Jerada: [34.31, -2.16],
  Figuig: [32.1167, -1.2269],
  Guercif: [34.23, -3.36],
  Driouch: [34.9769, -3.391],
  Sefrou: [33.83, -4.83],
  "El Hajeb": [33.6928, -5.3711],
  Taounate: [34.5358, -4.64],
  Tiflet: [33.9, -6.33],
  "Khénifra": [32.93, -5.66],
  "Fquih Ben Salah": [32.5, -6.7],
  Azilal: [31.96, -6.56],
  "Kasba Tadla": [32.6, -6.26],
  "Oued Zem": [32.8619, -6.5711],
  "Sidi Bennour": [32.655, -8.4292],
  Azemmour: [33.2833, -8.3333],
  "El Kelaa des Sraghna": [32.05, -7.4],
  Chichaoua: [31.5333, -8.7667],
  Erfoud: [31.4361, -4.2328],
  "Kalaat M'Gouna": [31.2414, -6.1283],
  Tata: [29.7428, -7.9725],
  Biougra: [30.2144, -9.3708],
  "Sidi Ifni": [29.3798, -10.173],
  Assa: [28.6086, -9.4269],
  Boujdour: [26.1333, -14.4667],
  "Es-Semara": [26.7394, -11.6703],
  Tarfaya: [27.9133, -12.9317],
};

export const MOROCCO_CENTER: [number, number] = [31.8, -7.1];

function inMorocco(lat: number, lng: number) {
  return lat > 20.5 && lat < 36.2 && lng > -17.5 && lng < -0.9;
}

/**
 * Reads coordinates out of a Google Maps (or OSM) link when the link carries them,
 * e.g. ".../@34.0,-6.8,17z", "?q=34.0,-6.8", "!3d34.0!4d-6.8". Short links
 * (maps.app.goo.gl) carry none and return null.
 */
export function coordsFromMapsLink(link: string | null | undefined): [number, number] | null {
  if (!link) return null;
  let decoded = link;
  try {
    decoded = decodeURIComponent(link);
  } catch {
    /* keep the raw link */
  }
  const patterns = [
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|center|destination|mlat)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /\/place\/(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
  ];
  for (const re of patterns) {
    const m = decoded.match(re);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (inMorocco(lat, lng)) return [lat, lng];
    }
  }
  return null;
}

// ≈ 555 m north–south and ≈ 460 m east–west at Moroccan latitudes.
const GRID = 0.005;

/**
 * The position shown to the public: the centre of the grid cell the listing lies in,
 * never the point itself. Hosts give their address for verification only; students
 * get the exact address from the host.
 */
export function approximateCoords([lat, lng]: [number, number]): [number, number] {
  const snap = (v: number) => Math.round((Math.floor(v / GRID) + 0.5) * GRID * 1e5) / 1e5;
  return [snap(lat), snap(lng)];
}

/**
 * Listings that share a cell would sit on top of each other: spread them on a small
 * circle around the cell centre. Only their order is used, not their true position.
 */
export function spreadShared<T extends { lat: number; lng: number }>(points: T[]): T[] {
  const cells = new Map<string, T[]>();
  for (const p of points) {
    const key = `${p.lat},${p.lng}`;
    cells.set(key, [...(cells.get(key) ?? []), p]);
  }
  return [...cells.values()].flatMap((group) =>
    group.length === 1
      ? group
      : group.map((p, i) => {
          const angle = (2 * Math.PI * i) / group.length;
          const r = GRID / 4;
          return {
            ...p,
            lat: p.lat + r * Math.cos(angle),
            lng: p.lng + (r * Math.sin(angle)) / Math.cos((p.lat * Math.PI) / 180),
          };
        }),
  );
}

/** Where to show a listing on a public map, or null when only its city is known. */
export function publicCoords(listing: {
  lat: number | null;
  lng: number | null;
  mapsLink: string | null;
}): [number, number] | null {
  const exact =
    listing.lat != null && listing.lng != null && inMorocco(listing.lat, listing.lng)
      ? ([listing.lat, listing.lng] as [number, number])
      : coordsFromMapsLink(listing.mapsLink);
  return exact ? approximateCoords(exact) : null;
}

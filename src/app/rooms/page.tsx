import type { Metadata } from "next";
import SearchView, { type SearchParams } from "@/components/search/SearchView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Chambres étudiantes à louer au Maroc",
  description: "Chambres pour étudiants dans les villes universitaires du Maroc : annonces vérifiées sur Bayt-Talib et annonces repérées sur d'autres sites.",
};

export default async function RoomsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <SearchView params={await searchParams} scope={{ type: "ROOM" }} basePath="/rooms" />;
}

import type { Metadata } from "next";
import SearchView, { type SearchParams } from "@/components/search/SearchView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Studios étudiants à louer au Maroc",
  description: "Studios pour étudiants dans les villes universitaires du Maroc : annonces vérifiées sur Bayt-Talib et annonces repérées sur d'autres sites.",
};

export default async function StudiosPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <SearchView params={await searchParams} scope={{ type: "STUDIO" }} basePath="/studios" />;
}

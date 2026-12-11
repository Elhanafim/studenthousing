import type { Metadata } from "next";
import SearchView, { type SearchParams } from "@/components/search/SearchView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Colocations étudiantes au Maroc",
  description: "Colocations et colivings pour étudiants au Maroc : annonces vérifiées sur Bayt-Talib et annonces repérées sur d'autres sites.",
};

export default async function ColocationPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <SearchView params={await searchParams} scope={{ colocation: true, title: "Colocations" }} basePath="/colocation" />;
}

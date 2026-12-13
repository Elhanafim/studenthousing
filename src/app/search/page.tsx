import type { Metadata } from "next";
import SearchView, { type SearchParams } from "@/components/search/SearchView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Logements étudiants : chambres, studios et colocations",
  description: "Chambres, studios et appartements pour étudiants partout au Maroc, vérifiés à la main et sans commission.",
};

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <SearchView params={await searchParams} basePath="/search" />;
}

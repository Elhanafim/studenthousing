"use client";

import "leaflet/dist/leaflet.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import { MOROCCO_CENTER } from "@/lib/geo";

/** A listing (price pill, links to its page) or a residence (links to /residences/[slug]; price when it publishes one). */
export type MapPoint = {
  id: string;
  lat: number;
  lng: number;
  price: number | null;
  title: string;
  image?: string;
  kind?: "listing" | "residence";
  href?: string;
};
export type CityBubble = { city: string; lat: number; lng: number; count: number };

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string);

const fmt = (n: number) => `${Math.round(n).toLocaleString("fr-FR").replace(/ /g, " ")} MAD`;

/** Builds the popup with DOM APIs so user-written titles are never parsed as HTML. */
const pillText = (p: MapPoint) =>
  p.kind === "residence" ? (p.price != null ? `Résidence · dès ${fmt(p.price)}` : "Résidence") : p.price != null ? fmt(p.price) : "Prix non indiqué";

function popupNode(p: MapPoint) {
  const a = document.createElement("a");
  a.href = p.href ?? `/listings/${p.id}`;
  a.className = "block w-[220px] no-underline text-inherit";
  if (p.image) {
    const img = document.createElement("img");
    img.src = p.image;
    img.alt = "";
    img.className = "mb-2 h-[120px] w-full rounded-xl object-cover";
    a.appendChild(img);
  }
  const t = document.createElement("p");
  t.className = "m-0 text-sm leading-snug text-ink";
  t.textContent = p.title;
  const pr = document.createElement("p");
  pr.className = "m-0 mt-1 text-sm font-medium text-ink";
  if (p.kind === "residence") {
    const k = document.createElement("p");
    k.className = "m-0 mt-1 text-xs text-ink-soft";
    k.textContent = "Résidence étudiante";
    pr.textContent = p.price != null ? `Dès ${fmt(p.price)}/mois` : "Tarifs non publiés";
    a.append(t, k, pr);
    return a;
  }
  pr.textContent = p.price != null ? `${fmt(p.price)}/mois` : "Prix non indiqué";
  a.append(t, pr);
  return a;
}

export default function SearchMap({
  points,
  cities,
  activeId,
}: {
  points: MapPoint[];
  cities: CityBubble[];
  activeId: string | null;
}) {
  const router = useRouter();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  // Markers are created after Leaflet loads, so they read the active id from here.
  const active = useRef(activeId);

  useEffect(() => {
    active.current = activeId;
  }, [activeId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;

      if (!mapRef.current) {
        mapRef.current = L.map(el.current, { zoomControl: false, scrollWheelZoom: true, attributionControl: true }).setView(MOROCCO_CENTER, 5);
        L.control.zoom({ position: "bottomleft" }).addTo(mapRef.current);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(mapRef.current);
      }
      const map = mapRef.current;

      markers.current.forEach((m) => m.remove());
      markers.current.clear();
      const bounds: [number, number][] = [];

      for (const p of points) {
        const isActive = p.id === active.current;
        const icon = L.divIcon({
          className: "",
          html: `<span class="map-pill${p.kind === "residence" ? " is-residence" : ""}${isActive ? " is-active" : ""}">${escapeHtml(pillText(p))}</span>`,
          iconSize: [0, 0],
        });
        const m = L.marker([p.lat, p.lng], { icon, title: p.title, keyboard: true, zIndexOffset: isActive ? 1000 : 0 })
          .bindPopup(() => popupNode(p), { closeButton: false, offset: [0, -12] })
          .addTo(map);
        markers.current.set(p.id, m);
        bounds.push([p.lat, p.lng]);
      }

      for (const c of cities) {
        const label = `${c.count} logement${c.count > 1 ? "s" : ""}`;
        const icon = L.divIcon({ className: "", html: `<span class="map-pill is-city">${escapeHtml(c.city)} · ${label}</span>`, iconSize: [0, 0] });
        const m = L.marker([c.lat, c.lng], { icon, title: `${c.city} : ${label}`, keyboard: true })
          .on("click", () => router.push(`/search?city=${encodeURIComponent(c.city)}`, { scroll: false }))
          .addTo(map);
        markers.current.set(`city:${c.city}`, m);
        bounds.push([c.lat, c.lng]);
      }

      if (bounds.length === 1) map.setView(bounds[0], 13);
      else if (bounds.length > 1) map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
      setTimeout(() => map.invalidateSize(), 50);
    })();
    return () => {
      cancelled = true;
    };
  }, [points, cities, router]);

  useEffect(() => {
    markers.current.forEach((m, id) => {
      const pill = m.getElement()?.querySelector(".map-pill");
      if (!pill) return;
      pill.classList.toggle("is-active", id === activeId);
      if (id === activeId) m.setZIndexOffset(1000);
      else m.setZIndexOffset(0);
    });
  }, [activeId, points]);

  useEffect(
    () => () => {
      mapRef.current?.remove();
      mapRef.current = null;
    },
    [],
  );

  return <div ref={el} className="h-full w-full" role="region" aria-label="Carte des logements" />;
}

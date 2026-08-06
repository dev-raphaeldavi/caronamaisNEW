import { useEffect, useRef } from "react";

let loaderPromise: Promise<void> | null = null;
function loadMaps(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if ((window as any).google?.maps) return Promise.resolve();
  if (loaderPromise) return loaderPromise;
  loaderPromise = new Promise<void>((resolve, reject) => {
    (window as any).__caronaMapsReady = () => resolve();
    const key = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY;
    const channel = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID;
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${key}&loading=async&callback=__caronaMapsReady&channel=${channel}`;
    s.async = true;
    s.onerror = () => reject(new Error("Falha ao carregar Google Maps"));
    document.head.appendChild(s);
  });
  return loaderPromise;
}

export type RouteForMap = { coords: [number, number][] };

export function RouteMap({
  origem,
  destino,
  rotas,
  selected,
  onSelect,
}: {
  origem: { lat: number; lon: number };
  destino: { lat: number; lon: number };
  rotas: RouteForMap[];
  selected: number;
  onSelect?: (i: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const polysRef = useRef<any[]>([]);
  const markersRef = useRef<any[]>([]);

  useEffect(() => {
    let cancel = false;
    loadMaps().then(() => {
      if (cancel || !ref.current) return;
      const g = (window as any).google;
      if (!mapRef.current) {
        mapRef.current = new g.maps.Map(ref.current, {
          center: { lat: (origem.lat + destino.lat) / 2, lng: (origem.lon + destino.lon) / 2 },
          zoom: 7,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: "greedy",
          styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }],
        });
      }

      // limpa overlays
      polysRef.current.forEach((p) => p.setMap(null));
      polysRef.current = [];
      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];

      const bounds = new g.maps.LatLngBounds();
      bounds.extend({ lat: origem.lat, lng: origem.lon });
      bounds.extend({ lat: destino.lat, lng: destino.lon });

      // desenha rotas não selecionadas primeiro (cinza), depois selecionada (roxo) por cima
      const order = rotas.map((_, i) => i).sort((a, b) => (a === selected ? 1 : 0) - (b === selected ? 1 : 0));
      for (const i of order) {
        const r = rotas[i];
        if (!r.coords?.length) continue;
        const path = r.coords.map(([lng, lat]) => ({ lat, lng }));
        const isSel = i === selected;
        const poly = new g.maps.Polyline({
          path,
          strokeColor: isSel ? "#7c3aed" : "#9ca3af",
          strokeOpacity: isSel ? 1 : 0.7,
          strokeWeight: isSel ? 6 : 4,
          zIndex: isSel ? 10 : 1,
          map: mapRef.current,
          clickable: !!onSelect,
        });
        if (onSelect) poly.addListener("click", () => onSelect(i));
        polysRef.current.push(poly);
        path.forEach((p) => bounds.extend(p));
      }

      markersRef.current.push(new g.maps.Marker({
        position: { lat: origem.lat, lng: origem.lon }, map: mapRef.current,
        label: { text: "A", color: "#fff", fontWeight: "700" },
      }));
      markersRef.current.push(new g.maps.Marker({
        position: { lat: destino.lat, lng: destino.lon }, map: mapRef.current,
        label: { text: "B", color: "#fff", fontWeight: "700" },
      }));

      mapRef.current.fitBounds(bounds, 40);
    }).catch(() => {});
    return () => { cancel = true; };
  }, [origem.lat, origem.lon, destino.lat, destino.lon, rotas, selected]);

  return <div ref={ref} className="h-64 w-full overflow-hidden rounded-2xl bg-muted" />;
}

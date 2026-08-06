import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Input = z.object({
  origem: z.object({ lat: z.number(), lon: z.number() }),
  destino: z.object({ lat: z.number(), lon: z.number() }),
});

export type RouteAltDTO = {
  km: number;
  minutos: number;
  resumo: string;     // ex: "BR-232"
  pedagio: boolean;
  coords: [number, number][]; // [lon,lat]
};

// Polyline decoder (Google encoded polyline algorithm)
function decodePolyline(str: string): [number, number][] {
  let index = 0, lat = 0, lng = 0;
  const out: [number, number][] = [];
  while (index < str.length) {
    let b: number, shift = 0, result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    const dlat = (result & 1) ? ~(result >> 1) : (result >> 1);
    lat += dlat;
    shift = 0; result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    const dlng = (result & 1) ? ~(result >> 1) : (result >> 1);
    lng += dlng;
    out.push([lng / 1e5, lat / 1e5]);
  }
  return out;
}

export const fetchRouteAlternatives = createServerFn({ method: "POST" })
  .inputValidator((d) => Input.parse(d))
  .handler(async ({ data }): Promise<RouteAltDTO[]> => {
    const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;
    const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;
    if (!LOVABLE_API_KEY || !GOOGLE_MAPS_API_KEY) throw new Error("Google Maps connector not configured");

    const body = {
      origin: { location: { latLng: { latitude: data.origem.lat, longitude: data.origem.lon } } },
      destination: { location: { latLng: { latitude: data.destino.lat, longitude: data.destino.lon } } },
      travelMode: "DRIVE",
      routingPreference: "TRAFFIC_AWARE",
      computeAlternativeRoutes: true,
      languageCode: "pt-BR",
      regionCode: "BR",
      units: "METRIC",
      extraComputations: ["TOLLS"],
    };

    const res = await fetch("https://connector-gateway.lovable.dev/google_maps/routes/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "X-Connection-Api-Key": GOOGLE_MAPS_API_KEY,
        "Content-Type": "application/json",
        "X-Goog-FieldMask":
          "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters,routes.travelAdvisory.tollInfo,routes.description",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const t = await res.text();
      throw new Error(`Routes API ${res.status}: ${t.slice(0, 200)}`);
    }

    const json: any = await res.json();
    const rotas: RouteAltDTO[] = (json.routes || []).map((r: any) => {
      // Resumo: principais rodovias mencionadas nas instruções
      const counts: Record<string, number> = {};
      for (const leg of r.legs || []) {
        for (const s of leg.steps || []) {
          const txt: string = s.navigationInstruction?.instructions || "";
          const matches = txt.match(/\b(BR|PE|PB|RN|CE|AL|SE|BA|SP|RJ|MG|PR|SC|RS|GO|MT|MS|TO|PA|MA|PI|RO|AC|AM|RR|AP|DF|ES)-?\s?\d{2,4}\b/gi);
          if (matches) for (const m of matches) {
            const norm = m.replace(/\s/g, "").toUpperCase().replace(/^([A-Z]{2})(\d)/, "$1-$2");
            counts[norm] = (counts[norm] || 0) + (s.distanceMeters || 1);
          }
        }
      }
      const resumo = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([n]) => n)
        .join(" e ") || (r.description || "Rota");

      const segs: number = parseInt(r.duration || "0", 10) || 0;
      return {
        km: Math.round((r.distanceMeters || 0) / 1000),
        minutos: Math.round(segs / 60),
        resumo,
        pedagio: !!r.travelAdvisory?.tollInfo,
        coords: decodePolyline(r.polyline?.encodedPolyline || ""),
      };
    });

    return rotas;
  });

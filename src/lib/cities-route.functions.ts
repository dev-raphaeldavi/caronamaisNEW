import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Input = z.object({
  coords: z.array(z.tuple([z.number(), z.number()])).min(2), // [lon,lat][]
  origem: z.object({ lat: z.number(), lon: z.number(), nome: z.string().optional() }),
  destino: z.object({ lat: z.number(), lon: z.number(), nome: z.string().optional() }),
});

export type CityDTO = { nome: string; sub: string; lat: number; lon: number };

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371, toRad = (n: number) => (n * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function routeLength(coords: [number, number][]) {
  let km = 0;
  for (let i = 1; i < coords.length; i++)
    km += haversineKm({ lat: coords[i - 1][1], lon: coords[i - 1][0] }, { lat: coords[i][1], lon: coords[i][0] });
  return km;
}

function sampleRoute(coords: [number, number][], stepKm: number): [number, number][] {
  const total = routeLength(coords);
  const n = Math.min(60, Math.max(10, Math.round(total / stepKm)));
  const target = total / (n + 1);
  const samples: [number, number][] = [];
  let walked = 0, next = target;
  for (let i = 0; i < coords.length - 1 && samples.length < n; i++) {
    const a = coords[i], b = coords[i + 1];
    const seg = haversineKm({ lat: a[1], lon: a[0] }, { lat: b[1], lon: b[0] });
    while (seg > 0 && walked + seg >= next && samples.length < n) {
      const t = (next - walked) / seg;
      samples.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      next += target;
    }
    walked += seg;
  }
  return samples;
}

function norm(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(",")[0].trim().toLowerCase();
}

export const citiesAlongRouteGoogle = createServerFn({ method: "POST" })
  .inputValidator((d) => Input.parse(d))
  .handler(async ({ data }): Promise<CityDTO[]> => {
    const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;
    const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;
    if (!LOVABLE_API_KEY || !GOOGLE_MAPS_API_KEY) throw new Error("Google Maps connector not configured");

    const coords = data.coords as [number, number][];
    const samples = sampleRoute(coords, 12);
    const excluir = new Set([data.origem.nome, data.destino.nome].filter(Boolean).map((s) => norm(s as string)));

    const seen = new Map<string, CityDTO & { progress: number }>();

    const lookup = async ([lon, lat]: [number, number], progress: number) => {
      const url = `https://connector-gateway.lovable.dev/google_maps/maps/api/geocode/json?latlng=${lat},${lon}&language=pt-BR`;
      try {
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "X-Connection-Api-Key": GOOGLE_MAPS_API_KEY },
        });
        if (!res.ok) return;
        const j: any = await res.json();
        const results: any[] = j.results || [];
        // Procura entre todos os resultados o primeiro que tenha uma locality/cidade
        let city = "", state = "", country = "", loc: any = null;
        for (const r of results) {
          const comps: any[] = r.address_components || [];
          const c = comps.find((x) => x.types?.includes("locality"))?.long_name
            || comps.find((x) => x.types?.includes("administrative_area_level_2"))?.long_name;
          if (!c) continue;
          city = c;
          state = comps.find((x) => x.types?.includes("administrative_area_level_1"))?.short_name || "";
          country = comps.find((x) => x.types?.includes("country"))?.short_name || "";
          loc = r.geometry?.location;
          break;
        }
        if (!city || country !== "BR" || !loc) return;
        const k = norm(city);
        if (excluir.has(k)) return;
        const dist = haversineKm({ lat: loc.lat, lon: loc.lng }, { lat, lon });
        if (dist > 40) return;
        if (haversineKm({ lat: loc.lat, lon: loc.lng }, data.origem) < 6) return;
        if (haversineKm({ lat: loc.lat, lon: loc.lng }, data.destino) < 6) return;
        const existing = seen.get(k);
        if (!existing || existing.progress > progress) {
          seen.set(k, {
            nome: state ? `${city}, ${state}` : city,
            sub: [city, state, "Brasil"].filter(Boolean).join(", "),
            lat: loc.lat,
            lon: loc.lng,
            progress,
          });
        }
      } catch {}
    };

    // batched, max 6 concurrent
    let progressKm = 0;
    const total = routeLength(coords) || 1;
    const tasks = samples.map((s, i) => ({ s, p: ((i + 1) / (samples.length + 1)) * total }));
    for (let i = 0; i < tasks.length; i += 6) {
      const batch = tasks.slice(i, i + 6);
      await Promise.all(batch.map((t) => lookup(t.s, t.p)));
    }

    return Array.from(seen.values())
      .sort((a, b) => a.progress - b.progress)
      .slice(0, 14)
      .map(({ progress, ...rest }) => rest);
  });

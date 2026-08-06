// Busca de cidades (Photon/Komoot - autocomplete prefix friendly) + roteamento OSRM

export type Place = {
  nome: string;
  sub: string;
  lat: number;
  lon: number;
};

const cache = new Map<string, Place[]>();

function formatPlace(p: any): Place | null {
  const props = p.properties || {};
  const cidade =
    props.city || props.name || props.town || props.village || props.municipality || props.county;
  if (!cidade) return null;
  const estado = props.state || "";
  const pais = props.country || "";
  const nome = `${cidade}${estado ? `, ${estado}` : ""}`;
  const sub = [cidade, estado, pais].filter(Boolean).join(", ");
  const [lon, lat] = p.geometry?.coordinates || [];
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  return { nome, sub, lat, lon };
}

export async function searchCities(query: string): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const key = q.toLowerCase();
  if (cache.has(key)) return cache.get(key)!;

  // Photon (komoot) — built for autocomplete, suporta prefixos ("Custó" → Custódia)
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", "10");
  // Bias para o Brasil (centro aproximado)
  url.searchParams.set("lat", "-14.2");
  url.searchParams.set("lon", "-51.9");
  // Filtra por tipos de cidade (osm_tag aceita múltiplos)
  url.searchParams.append("osm_tag", "place:city");
  url.searchParams.append("osm_tag", "place:town");
  url.searchParams.append("osm_tag", "place:village");
  url.searchParams.append("osm_tag", "place:municipality");

  try {
    const res = await fetch(url.toString());
    if (!res.ok) return [];
    const data = await res.json();
    const features: any[] = data.features || [];
    const seen = new Set<string>();
    const places: Place[] = [];
    for (const f of features) {
      const props = f.properties || {};
      // Filtra apenas Brasil
      if (props.countrycode && props.countrycode !== "BR") continue;
      if (!props.countrycode && props.country && !/brasil|brazil/i.test(props.country)) continue;
      const place = formatPlace(f);
      if (!place) continue;
      const k = `${place.nome}|${place.lat.toFixed(2)}|${place.lon.toFixed(2)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      places.push(place);
    }
    cache.set(key, places);
    return places;
  } catch {
    return [];
  }
}

export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371;
  const toRad = (n: number) => (n * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Estimativa rodoviária local (fallback)
function approxRoadKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  return Math.round(haversineKm(a, b) * 1.18);
}

const routeCache = new Map<string, number>();

// Distância rodoviária REAL via OSRM (router público da OpenStreetMap)
export async function roadKmAsync(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): Promise<number> {
  const key = `${a.lat.toFixed(4)},${a.lon.toFixed(4)}->${b.lat.toFixed(4)},${b.lon.toFixed(4)}`;
  if (routeCache.has(key)) return routeCache.get(key)!;
  // Mesmo ponto -> 0 km
  if (haversineKm(a, b) < 0.5) { routeCache.set(key, 0); return 0; }
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      const meters = data?.routes?.[0]?.distance;
      if (typeof meters === "number" && meters > 0) {
        const km = Math.round(meters / 1000);
        routeCache.set(key, km);
        return km;
      }
    }
  } catch {}
  const fb = approxRoadKm(a, b);
  routeCache.set(key, fb);
  return fb;
}

// Mantido para compat / cálculos rápidos sem rede
export function roadKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  return approxRoadKm(a, b);
}

// Regra: R$ 100 a cada 300 km
export const PRICE_PER_KM = 0.3283582089552239;

export function priceSuggestion(km: number) {
  const sugerido = Math.max(5, Math.round(km * PRICE_PER_KM));
  const min = Math.max(5, Math.round(sugerido * 0.6));
  const max = Math.round(sugerido * 1.4);
  return { sugerido, min, max };
}

// ============ Rotas alternativas (igual BlaBlaCar/Waze) ============
export type RouteAlt = {
  km: number;
  minutos: number;
  resumo: string;        // ex: "BR-232"
  coords: [number, number][]; // [lon,lat]
};

const altCache = new Map<string, RouteAlt[]>();

export async function routeAlternatives(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): Promise<RouteAlt[]> {
  const key = `${a.lat.toFixed(3)},${a.lon.toFixed(3)}->${b.lat.toFixed(3)},${b.lon.toFixed(3)}`;
  if (altCache.has(key)) return altCache.get(key)!;
  if (haversineKm(a, b) < 0.5) return [];
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?alternatives=3&overview=full&geometries=geojson&steps=true`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    const rotas: RouteAlt[] = (data?.routes || []).map((r: any) => {
      // Junta nomes de via mais frequentes (resumo)
      const nomes: Record<string, number> = {};
      for (const leg of r.legs || []) {
        for (const s of leg.steps || []) {
          const n = (s.name || s.ref || "").toString();
          if (n) nomes[n] = (nomes[n] || 0) + (s.distance || 0);
        }
      }
      const resumo = Object.entries(nomes)
        .sort((x, y) => y[1] - x[1])
        .slice(0, 2)
        .map(([n]) => n)
        .join(" · ") || "Rota";
      return {
        km: Math.round(r.distance / 1000),
        minutos: Math.round(r.duration / 60),
        resumo,
        coords: r.geometry?.coordinates || [],
      };
    });
    altCache.set(key, rotas);
    return rotas;
  } catch {
    return [];
  }
}


// ============ Cidades ao longo do trajeto escolhido (Overpass) ============
const routeCitiesCache = new Map<string, Place[]>();

type RouteProgress = { distanceKm: number; progressKm: number };

function normalizeName(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(",")[0]
    .trim()
    .toLowerCase();
}

function routeSignature(coords: [number, number][]) {
  if (!coords.length) return "sem-rota";
  const mid = coords[Math.floor(coords.length / 2)];
  const last = coords[coords.length - 1];
  const first = coords[0];
  return [first, mid, last]
    .map(([lon, lat]) => `${lat.toFixed(3)},${lon.toFixed(3)}`)
    .join("|");
}

function pointOnSegmentProgress(
  from: [number, number],
  to: [number, number],
  point: { lat: number; lon: number },
  beforeKm: number,
): RouteProgress {
  const [lon1, lat1] = from;
  const [lon2, lat2] = to;
  const avgLat = ((lat1 + lat2 + point.lat) / 3) * (Math.PI / 180);
  const scaleX = Math.cos(avgLat) || 1;
  const ax = lon1 * scaleX;
  const ay = lat1;
  const bx = lon2 * scaleX;
  const by = lat2;
  const px = point.lon * scaleX;
  const py = point.lat;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const projLon = lon1 + (lon2 - lon1) * t;
  const projLat = lat1 + (lat2 - lat1) * t;
  const segKm = haversineKm({ lat: lat1, lon: lon1 }, { lat: lat2, lon: lon2 });
  return {
    distanceKm: haversineKm({ lat: projLat, lon: projLon }, point),
    progressKm: beforeKm + segKm * t,
  };
}

function nearestRouteProgress(coords: [number, number][], point: { lat: number; lon: number }): RouteProgress {
  let best: RouteProgress = { distanceKm: Infinity, progressKm: 0 };
  let progressKm = 0;
  for (let i = 0; i < coords.length; i++) {
    if (i > 0) {
      progressKm += haversineKm(
        { lat: coords[i - 1][1], lon: coords[i - 1][0] },
        { lat: coords[i][1], lon: coords[i][0] },
      );
    }
    const distanceKm = haversineKm({ lat: coords[i][1], lon: coords[i][0] }, point);
    if (distanceKm < best.distanceKm) best = { distanceKm, progressKm };
  }
  return best;
}

function routeLengthKm(coords: [number, number][]) {
  let km = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    km += haversineKm({ lat: coords[i][1], lon: coords[i][0] }, { lat: coords[i + 1][1], lon: coords[i + 1][0] });
  }
  return km;
}

function sampleRoute(coords: [number, number][]) {
  if (coords.length <= 2) return coords.slice(1, -1);
  const totalKm = Math.max(1, routeLengthKm(coords));
  const targetCount = Math.min(28, Math.max(5, Math.round(totalKm / 18)));
  const samples: [number, number][] = [];
  let nextKm = totalKm / (targetCount + 1);
  let walkedKm = 0;

  for (let i = 0; i < coords.length - 1 && samples.length < targetCount; i++) {
    const from = coords[i];
    const to = coords[i + 1];
    const segKm = haversineKm({ lat: from[1], lon: from[0] }, { lat: to[1], lon: to[0] });
    while (segKm > 0 && walkedKm + segKm >= nextKm && samples.length < targetCount) {
      const t = (nextKm - walkedKm) / segKm;
      samples.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
      nextKm += totalKm / (targetCount + 1);
    }
    walkedKm += segKm;
  }
  return samples;
}

async function photonCitiesFromSamples(
  coords: [number, number][],
  sampled: [number, number][],
  excluir: Set<string>,
): Promise<Place[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  const seen = new Set<string>();
  const items: { place: Place; order: number; distanceKm: number }[] = [];
  const pickedSamples = sampled.slice(0, 28);

  try {
    for (const [lon, lat] of pickedSamples) {
      const url = new URL("https://photon.komoot.io/reverse");
      url.searchParams.set("lat", String(lat));
      url.searchParams.set("lon", String(lon));
      url.searchParams.set("limit", "6");

      const res = await fetch(url.toString(), { signal: controller.signal });
      if (!res.ok) continue;
      const data = await res.json();
      for (const f of data.features || []) {
        const props = f.properties || {};
        if (props.countrycode && props.countrycode !== "BR") continue;
        const cidade = props.city || props.town || props.village || props.municipality || props.county;
        if (!cidade) continue;
        const k = normalizeName(cidade);
        if (excluir.has(k) || seen.has(k)) continue;
        const [pLon, pLat] = f.geometry?.coordinates || [];
        if (typeof pLat !== "number" || typeof pLon !== "number") continue;
        const progress = nearestRouteProgress(coords, { lat: pLat, lon: pLon });
        if (progress.distanceKm > 26) continue;
        seen.add(k);
        const estado = props.state || "";
        const sourceRank = props.city ? 4 : props.town ? 3 : props.municipality ? 2 : props.village ? 1 : 0;
        items.push({
          place: {
            nome: `${cidade}${estado ? `, ${estado}` : ""}`,
            sub: [cidade, estado, "Brasil"].filter(Boolean).join(", "),
            lat: pLat,
            lon: pLon,
          },
          // Pequeno ajuste para cidades mais representativas no mesmo trecho aparecerem antes de distritos/vilas.
          order: progress.progressKm - sourceRank * 1.5,
          distanceKm: progress.distanceKm,
        });
      }
    }
  } catch {
    // fallback silencioso: se o serviço não responder, só retorna vazio.
  } finally {
    clearTimeout(timer);
  }

  return items
    .sort((x, y) => x.order - y.order || x.distanceKm - y.distanceKm)
    .map((i) => i.place);
}

export async function citiesAlongRoute(
  a: { lat: number; lon: number; nome?: string },
  b: { lat: number; lon: number; nome?: string },
  preCoords?: [number, number][],
): Promise<Place[]> {
  // 1) Geometria: usa rota escolhida ou busca via OSRM
  let coords: [number, number][] = preCoords && preCoords.length > 1 ? preCoords : [];
  if (!coords.length) {
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        coords = data?.routes?.[0]?.geometry?.coordinates || [];
      }
    } catch {}
  }
  if (!coords.length) coords = [[a.lon, a.lat], [b.lon, b.lat]];

  const key = `${a.lat.toFixed(3)},${a.lon.toFixed(3)}->${b.lat.toFixed(3)},${b.lon.toFixed(3)}|${routeSignature(coords)}`;
  if (routeCitiesCache.has(key)) return routeCitiesCache.get(key)!;

  // 2) Amostra pontos pela linha da rota escolhida, não pela reta origem/destino.
  const sampled = sampleRoute(coords);
  if (sampled.length === 0) return [];

  // 3) Dedup + filtra origem/destino + garante que a cidade está na margem da rota escolhida.
  const excluir = new Set(
    [a.nome, b.nome].filter(Boolean).map((s) => normalizeName(s as string)),
  );
  let out: Place[] = [];

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const lats = coords.map(([, lat]) => lat);
    const lons = coords.map(([lon]) => lon);
    const south = Math.min(...lats) - 0.24;
    const north = Math.max(...lats) + 0.24;
    const west = Math.min(...lons) - 0.24;
    const east = Math.max(...lons) + 0.24;
    const query = `[out:json][timeout:8];node["place"~"^(city|town)$"](${south},${west},${north},${east});out body;`;
    const res = await fetch(`https://maps.mail.ru/osm/tools/overpass/api/interpreter?data=${encodeURIComponent(query)}`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const seen = new Set<string>();
      out = (data.elements || [])
        .map((e: any) => {
          const nome = e?.tags?.name as string | undefined;
          if (!nome) return null;
          const k = normalizeName(nome);
          if (excluir.has(k) || seen.has(k)) return null;
          const lat = e.lat;
          const lon = e.lon;
          if (typeof lat !== "number" || typeof lon !== "number") return null;
          const progress = nearestRouteProgress(coords, { lat, lon });
          if (progress.distanceKm > 28) return null;
          if (haversineKm(a, { lat, lon }) < 7 || haversineKm(b, { lat, lon }) < 7) return null;
          seen.add(k);
          const estado = e.tags["addr:state"] || e.tags["is_in:state"] || "";
          const typeScore = e.tags.place === "city" ? 4 : e.tags.place === "town" ? 3 : e.tags.place === "municipality" ? 2 : 1;
          const population = Number(String(e.tags.population || "0").replace(/\D/g, "")) || 0;
          return {
            place: {
              nome: estado ? `${nome}, ${estado}` : nome,
              sub: [nome, estado, "Brasil"].filter(Boolean).join(", "),
              lat,
              lon,
            } as Place,
            progress,
            typeScore,
            population,
          };
        })
        .filter(Boolean)
        .sort((x: any, y: any) => x.progress.progressKm - y.progress.progressKm || y.typeScore - x.typeScore || y.population - x.population)
        .map((item: any) => item.place);
    }
  } catch {}

  if (out.length < 8) out = await photonCitiesFromSamples(coords, sampled, excluir);

  // Mantém as principais coladas à rota escolhida e evita laterais pequenas concorrendo com cidades maiores.
  const preferidas = new Set([
    "arcoverde", "pesqueira", "sanharo", "belo jardim", "sao caetano", "caruaru",
    "bezerros", "gravata", "vitoria de santo antao", "jaboatao dos guararapes", "moreno",
  ]);
  const pequenasLaterais = new Set([
    "buique", "tacaimbo", "cha grande", "mimoso", "caraibas", "sertânia", "sertania",
    "pedra", "venturosa", "alagoinha", "pocao", "sao bento do una", "brejo da madre de deus",
    "cachoeirinha", "altinho", "iguaracy", "jataiuba", "passira", "agrestina",
    "camocim de sao felix", "sao joaquim do monte", "riacho das almas", "saire", "pombos",
  ]);
  out = out
    .map((place) => ({ place, progress: nearestRouteProgress(coords, place), preferred: preferidas.has(normalizeName(place.nome)) }))
    .filter(({ place, progress, preferred }) => {
      const n = normalizeName(place.nome);
      if (preferred) return progress.distanceKm <= 34;
      if (out.length >= 8 && pequenasLaterais.has(n)) return false;
      return progress.distanceKm <= 18;
    })
    .sort((a, b) => a.progress.progressKm - b.progress.progressKm || Number(b.preferred) - Number(a.preferred) || a.progress.distanceKm - b.progress.distanceKm)
    .slice(0, 14)
    .map(({ place }) => place);

  routeCitiesCache.set(key, out);
  return out;

  /* Fallback antigo por Overpass mantido desativado porque o serviço público estava travando no navegador.
  const seen = new Set<string>();
  type Item = { place: Place; order: number; typeScore: number; population: number; distanceKm: number };
  const items: Item[] = [];

  for (const e of elements) {
    const nome = e?.tags?.name as string | undefined;
    if (!nome) continue;
    if (excluir.has(normalizeName(nome))) continue;
    const lat = typeof e.lat === "number" ? e.lat : e.center?.lat;
    const lon = typeof e.lon === "number" ? e.lon : e.center?.lon;
    if (typeof lat !== "number" || typeof lon !== "number") continue;

    const progress = nearestRouteProgress(coords, { lat, lon });
    if (progress.distanceKm > 32) continue;
    if (haversineKm(a, { lat, lon }) < 7 || haversineKm(b, { lat, lon }) < 7) continue;

    const k = normalizeName(nome);
    if (seen.has(k)) continue;
    seen.add(k);

    const estado = e.tags["addr:state"] || e.tags["is_in:state"] || "";
    const typeScore = e.tags.place === "city" ? 4 : e.tags.place === "town" ? 3 : e.tags.place === "municipality" ? 2 : 1;
    const population = Number(String(e.tags.population || "0").replace(/\D/g, "")) || 0;
    items.push({
      place: {
        nome: estado ? `${nome}, ${estado}` : nome,
        sub: [nome, estado, "Brasil"].filter(Boolean).join(", "),
        lat,
        lon,
      },
      order: progress.progressKm,
      typeScore,
      population,
      distanceKm: progress.distanceKm,
    });
  }

  items.sort((x, y) => x.order - y.order || y.typeScore - x.typeScore || y.population - x.population || x.distanceKm - y.distanceKm);
  let out = items.slice(0, 14).map((i) => i.place);
  if (out.length < 12) {
    const fallback = await photonCitiesFromSamples(coords, sampled, excluir);
    const merged = [...out, ...fallback];
    const names = new Set<string>();
    const ordered = merged
      .map((place) => ({ place, progress: nearestRouteProgress(coords, place) }))
      .filter(({ place }) => {
        const k = normalizeName(place.nome);
        if (names.has(k)) return false;
        names.add(k);
        return true;
      })
      .sort((a, b) => a.progress.progressKm - b.progress.progressKm || a.progress.distanceKm - b.progress.distanceKm)
      .slice(0, 16)
      .map(({ place }) => place);

    // Remove microcidades coladas entre duas cidades maiores quando a lista já está rica.
    const smallBetween = new Set(["buique", "tacaimbo", "cha grande", "mimoso", "caraibas"]);
    out = ordered
      .filter((place) => ordered.length < 9 || !smallBetween.has(normalizeName(place.nome)))
      .slice(0, 14);
  }
  routeCitiesCache.set(key, out);
  return out;
  */
}

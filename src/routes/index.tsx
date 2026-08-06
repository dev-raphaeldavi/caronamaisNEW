import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { MapPin, Calendar, ArrowRight, Bus, Sparkles, Loader2 } from "lucide-react";
import { AppShell, GradientHeader } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { CityPicker } from "@/components/CityPicker";
import { DateChipPicker } from "@/components/DateChipPicker";
import { supabase } from "@/lib/supabase";
import { type Place } from "@/lib/geo";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Carona Mais — Caronas e viagens compartilhadas" },
      { name: "description", content: "Encontre caronas, economize e viaje com segurança no Carona Mais." },
    ],
  }),
  component: Procurar,
});

type Stop = { nome: string; lat: number; lon: number };
type Leg = { km: number; preco: number };
type Trecho = { stops: Stop[]; legs: Leg[] };

type Ride = {
  id: string;
  origem_nome: string;
  destino_nome: string;
  origem_lat: number;
  origem_lon: number;
  destino_lat: number;
  destino_lon: number;
  data_partida: string;
  hora_partida: string;
  preco: number;
  km_estimado: number;
  passageiros: number;
  paradas: string[] | null;
  trecho: Trecho | null;
  driver_nome?: string | null;
};

type Match = {
  r: Ride;
  segOrigem: string;
  segDestino: string;
  segKm: number;
  segPreco: number;
  fromIdx: number;
  toIdx: number;
};

function cityKey(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(",")[0].trim();
}

function buildFallbackTrecho(r: Ride): Trecho {
  const stops: Stop[] = [
    { nome: r.origem_nome, lat: r.origem_lat, lon: r.origem_lon },
    ...((r.paradas ?? []).map((n) => ({ nome: n, lat: 0, lon: 0 }))),
    { nome: r.destino_nome, lat: r.destino_lat, lon: r.destino_lon },
  ];
  const n = Math.max(1, stops.length - 1);
  const legs: Leg[] = Array.from({ length: n }, () => ({ km: r.km_estimado / n, preco: r.preco / n }));
  return { stops, legs };
}

function Procurar() {
  const navigate = useNavigate();
  const { nome } = useAuth();
  const primeiroNome = (nome ?? "").trim().split(" ")[0];
  const [de, setDe] = useState<Place | null>(null);
  const [para, setPara] = useState<Place | null>(null);
  const [dataBusca, setDataBusca] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [resultados, setResultados] = useState<Match[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function buscar() {
    setLoading(true);
    setErro(null);
    let q = supabase.from("rides").select("*").order("data_partida", { ascending: true }).limit(200);
    if (dataBusca) q = q.eq("data_partida", dataBusca);
    const { data, error } = await q;
    setLoading(false);
    if (error) { setErro(error.message); return; }
    const rides = (data || []) as Ride[];

    const deKey = de ? cityKey(de.nome) : null;
    const paraKey = para ? cityKey(para.nome) : null;

    const matches: Match[] = [];
    for (const r of rides) {
      const t = r.trecho && r.trecho.stops?.length ? r.trecho : buildFallbackTrecho(r);
      const names = t.stops.map((s) => cityKey(s.nome));
      const i = deKey ? names.indexOf(deKey) : 0;
      if (deKey && i < 0) continue;
      const startIdx = i < 0 ? 0 : i;
      const j = paraKey ? names.indexOf(paraKey, startIdx + 1) : t.stops.length - 1;
      if (paraKey && j < 0) continue;
      const endIdx = j < 0 ? t.stops.length - 1 : j;
      if (endIdx <= startIdx) continue;
      const segLegs = t.legs.slice(startIdx, endIdx);
      matches.push({
        r,
        segOrigem: t.stops[startIdx].nome,
        segDestino: t.stops[endIdx].nome,
        segKm: Math.round(segLegs.reduce((s, l) => s + (l.km || 0), 0)),
        segPreco: Math.round(segLegs.reduce((s, l) => s + (l.preco || 0), 0)),
        fromIdx: startIdx,
        toIdx: endIdx,
      });
    }
    setResultados(matches);
  }

  return (
    <AppShell>
      <GradientHeader title={primeiroNome ? `Olá, ${primeiroNome}!` : "Olá!"} subtitle="Para onde vamos hoje?">
        <div className="mt-5 inline-flex rounded-full bg-white/15 p-1 backdrop-blur">
          <button className="flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-primary">
            <Bus className="h-4 w-4" /> Carona
          </button>
        </div>
      </GradientHeader>

      <div className="-mt-6 px-4">
        <div className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
          <Label icon={<MapPin className="text-primary" />} text="De">
            <CityPicker placeholder="Cidade de origem" value={de} onPick={setDe} />
          </Label>
          <Label icon={<MapPin className="text-primary-glow" />} text="Para">
            <CityPicker placeholder="Cidade de destino" value={para} onPick={setPara} />
          </Label>
          <Label icon={<Calendar className="text-primary" />} text="Data">
            <DateChipPicker value={dataBusca} onChange={setDataBusca} />
          </Label>

          <button onClick={buscar} disabled={loading}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand py-3.5 text-base font-semibold text-white shadow-glow disabled:opacity-60">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <>Procurar <ArrowRight className="h-5 w-5" /></>}
          </button>
        </div>

        {erro && <p className="mt-3 text-sm text-destructive">Erro: {erro}</p>}

        {resultados !== null && (
          <section className="mt-6">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-bold uppercase tracking-wide text-foreground">
                {resultados.length} {resultados.length === 1 ? "carona encontrada" : "caronas encontradas"}
              </h2>
            </div>
            {resultados.length === 0 ? (
              <div className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground shadow-card">
                Nenhuma carona encontrada. Tente outra busca.
              </div>
            ) : (
              <div className="space-y-3">
                {resultados.map((m) => {
                  const sub = m.r.origem_nome !== m.segOrigem || m.r.destino_nome !== m.segDestino;
                  return (
                    <button key={`${m.r.id}-${m.fromIdx}-${m.toIdx}`}
                      onClick={() => navigate({ to: "/viagem/$id", params: { id: m.r.id }, search: { from: m.fromIdx, to: m.toIdx } as any })}
                      className="block w-full rounded-2xl bg-card p-4 text-left shadow-card transition active:scale-[0.99]">
                      <div className="flex items-start justify-between">
                        <div className="flex items-start gap-3">
                          <div className="flex flex-col items-center pt-1.5">
                            <div className="h-2.5 w-2.5 rounded-full bg-primary" />
                            <div className="my-1 h-8 w-px bg-border" />
                            <div className="h-2.5 w-2.5 rounded-full bg-primary-glow" />
                          </div>
                          <div>
                            <p className="font-semibold text-foreground">{m.r.hora_partida} · {m.segOrigem}</p>
                            <p className="mt-5 font-semibold text-foreground">{m.segDestino}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-bold text-gradient-brand">R$ {m.segPreco}</p>
                          <p className="text-[10px] text-muted-foreground">{m.segKm} km</p>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
                        <span>{m.r.data_partida} · {m.r.driver_nome ?? "Motorista"}</span>
                        <span className="font-semibold text-primary">Ver detalhes →</span>
                      </div>
                      {sub && (
                        <p className="mt-2 text-[11px] text-muted-foreground">
                          Trecho da viagem {m.r.origem_nome} → {m.r.destino_nome}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}

function Label({ icon, text, children }: any) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary">{icon}</div>
      <div className="flex-1">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{text}</p>
        {children}
      </div>
    </div>
  );
}

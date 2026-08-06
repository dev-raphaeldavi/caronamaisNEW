import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  MapPin, ArrowRight, ArrowLeft, Check, Clock, Users, Zap, Repeat,
  CheckCircle2, Eye, Loader2, DollarSign, Route as RouteIcon, Plus, X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { searchCities, roadKmAsync, priceSuggestion, type Place } from "@/lib/geo";
import { citiesAlongRouteGoogle } from "@/lib/cities-route.functions";
import { fetchRouteAlternatives, type RouteAltDTO } from "@/lib/routes.functions";
import { RouteMap } from "@/components/RouteMap";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";


export const Route = createFileRoute("/oferecer")({
  head: () => ({ meta: [{ title: "Oferecer carona — Carona Mais" }] }),
  component: Oferecer,
});


type Step =
  | "origem" | "destino" | "rota" | "paradas" | "data" | "hora"
  | "passageiros" | "auto" | "retorno" | "preco" | "comentario" | "resumo";

const steps: Step[] = [
  "origem","destino","rota","paradas","data","hora","passageiros","auto","retorno","preco","comentario","resumo",
];

function Oferecer() {
  const navigate = useNavigate();
  const { user, nome } = useAuth();
  const [step, setStep] = useState<Step>("origem");
  const [origem, setOrigem] = useState<Place | null>(null);
  const [destino, setDestino] = useState<Place | null>(null);
  const [rota, setRota] = useState(0);
  const [paradas, setParadas] = useState<Place[]>([]);
  const today = new Date().toISOString().slice(0, 10);
  const [data, setData] = useState(today);
  const [hora, setHora] = useState("17:00");
  const [passageiros, setPassageiros] = useState(3);
  const [confortoTras, setConfortoTras] = useState(false);
  const [autoReserva, setAutoReserva] = useState(false);
  const [retorno, setRetorno] = useState<boolean | null>(null);
  const [comentario, setComentario] = useState("");
  const [preco, setPreco] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [publicando, setPublicando] = useState(false);

  const [km, setKm] = useState(0);
  const sug = km ? priceSuggestion(km) : { sugerido: 0, min: 0, max: 0 };

  const [legs, setLegs] = useState<{ from: Place; to: Place; km: number }[]>([]);

  useEffect(() => {
    let cancel = false;
    (async () => {
      if (!origem || !destino) { setLegs([]); setKm(0); return; }
      const pts: Place[] = [origem, ...paradas, destino];
      const segs: { from: Place; to: Place; km: number }[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const k = await roadKmAsync(pts[i], pts[i + 1]);
        segs.push({ from: pts[i], to: pts[i + 1], km: k });
      }
      if (cancel) return;
      setLegs(segs);
      setKm(segs.reduce((s, l) => s + l.km, 0));
    })();
    return () => { cancel = true; };
  }, [origem, destino, paradas]);

  const totalLegKm = legs.reduce((s, l) => s + l.km, 0) || 1;

  // Preços por trecho — usuário pode ajustar cada um dentro do limite
  const [legPrices, setLegPrices] = useState<number[]>([]);
  const legsKey = legs.map((l) => `${l.from.lat.toFixed(3)},${l.to.lat.toFixed(3)},${l.km}`).join("|");
  useEffect(() => {
    if (!legs.length) { setLegPrices([]); return; }
    const base = preco ?? priceSuggestion(totalLegKm).sugerido;
    setLegPrices(legs.map((l) => Math.round((base * l.km) / totalLegKm)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legsKey]);

  const totalPreco = legPrices.length ? legPrices.reduce((s, p) => s + p, 0) : (preco ?? sug.sugerido);
  const precoAtual = totalPreco;

  const legsWithPrice = legs.map((l, i) => {
    const price = legPrices[i] ?? Math.round((precoAtual * l.km) / totalLegKm);
    const s = priceSuggestion(l.km).sugerido;
    const ratio = price / Math.max(1, s);
    const color: "green" | "yellow" | "red" = ratio <= 1.05 ? "green" : ratio <= 1.25 ? "yellow" : "red";
    return { ...l, price, suggested: s, color };
  });

  function setTotalProporcional(novo: number) {
    setPreco(novo);
    if (legs.length) setLegPrices(legs.map((l) => Math.round((novo * l.km) / totalLegKm)));
  }
  function setLegPrice(i: number, v: number) {
    const arr = [...legPrices];
    arr[i] = v;
    setLegPrices(arr);
    setPreco(arr.reduce((s, p) => s + p, 0));
  }

  useEffect(() => { if (km && preco == null) setPreco(sug.sugerido); }, [km]);

  // Rotas alternativas reais via Google Routes API
  const [alts, setAlts] = useState<RouteAltDTO[]>([]);
  const [altsLoading, setAltsLoading] = useState(false);
  useEffect(() => {
    if (!origem || !destino) { setAlts([]); return; }
    let cancel = false;
    setAltsLoading(true);
    fetchRouteAlternatives({ data: { origem: { lat: origem.lat, lon: origem.lon }, destino: { lat: destino.lat, lon: destino.lon } } })
      .then((rs: RouteAltDTO[]) => { if (!cancel) { setAlts(rs); setRota(0); } })
      .catch(() => { if (!cancel) setAlts([]); })
      .finally(() => { if (!cancel) setAltsLoading(false); });
    return () => { cancel = true; };
  }, [origem?.lat, origem?.lon, destino?.lat, destino?.lon]);

  const rotaSel = alts[rota];


  // Sugestões de cidades no caminho — usa a geometria da rota escolhida
  const [sugCidades, setSugCidades] = useState<Place[]>([]);
  const [sugLoading, setSugLoading] = useState(false);
  useEffect(() => {
    if (!origem || !destino || !rotaSel?.coords?.length) { setSugCidades([]); return; }
    let cancel = false;
    setSugLoading(true);
    citiesAlongRouteGoogle({
      data: {
        coords: rotaSel.coords as [number, number][],
        origem: { lat: origem.lat, lon: origem.lon, nome: origem.nome },
        destino: { lat: destino.lat, lon: destino.lon, nome: destino.nome },
      },
    })
      .then((cs: any[]) => { if (!cancel) setSugCidades(cs as Place[]); })
      .catch(() => { if (!cancel) setSugCidades([]); })
      .finally(() => { if (!cancel) setSugLoading(false); });
    return () => { cancel = true; };
  }, [origem?.lat, origem?.lon, destino?.lat, destino?.lon, rota, rotaSel?.coords?.length]);


  const idx = steps.indexOf(step);
  const next = () => setStep(steps[Math.min(idx + 1, steps.length - 1)]);
  const back = () => setStep(steps[Math.max(idx - 1, 0)]);

  async function publicar() {
    if (!user) return;
    setPublicando(true);
    setErro(null);
    const stopsFull = [origem!, ...paradas, destino!].map((p) => ({ nome: p.nome, lat: p.lat, lon: p.lon }));
    const legsFull = legsWithPrice.map((l: any) => ({ km: l.km, preco: l.price }));
    const trecho = { stops: stopsFull, legs: legsFull };
    const { error } = await supabase.from("rides").insert({
      driver_id: user.id, driver_nome: nome ?? user.email,
      origem_nome: origem!.nome, origem_lat: origem!.lat, origem_lon: origem!.lon,
      destino_nome: destino!.nome, destino_lat: destino!.lat, destino_lon: destino!.lon,
      paradas: paradas.map((p) => p.nome),
      data_partida: data, hora_partida: hora,
      passageiros, conforto_tras: confortoTras,
      auto_reserva: autoReserva, retorno, preco: totalPreco, km_estimado: km,
      comentario, trecho,
    }).select("id").single();
    setPublicando(false);
    if (error) setErro(error.message);
    else { setStep("resumo"); }
  }


  return (
    <AppShell>
      <div className="bg-gradient-brand px-4 pb-6 pt-6 text-white shadow-glow">
        <div className="flex items-center justify-between">
          <button onClick={back} disabled={idx === 0} className="rounded-full bg-white/20 p-2 disabled:opacity-30">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <p className="text-sm font-semibold">Oferecer carona</p>
          <span className="text-xs text-white/80">{idx + 1}/{steps.length}</span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20">
          <div className="h-full rounded-full bg-white transition-all" style={{ width: `${((idx+1)/steps.length)*100}%` }} />
        </div>
      </div>

      <div className="px-4 py-5">
        {step === "origem" && (
          <CityPicker title="De onde você vai sair?" placeholder="Cidade de origem"
            onPick={(p) => { setOrigem(p); next(); }} />
        )}
        {step === "destino" && (
          <CityPicker title="Onde você gostaria de deixar seus passageiros?" placeholder="Cidade de destino"
            onPick={(p) => { setDestino(p); next(); }} />
        )}
        {step === "rota" && (
          <>
            <h2 className="text-xl font-bold text-foreground">Escolha o trajeto</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {origem?.nome} → {destino?.nome}
            </p>

            {altsLoading && (
              <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Calculando rotas reais...
              </p>
            )}

            {!altsLoading && alts.length > 0 && origem && destino && (
              <div className="mt-4">
                <RouteMap
                  origem={{ lat: origem.lat, lon: origem.lon }}
                  destino={{ lat: destino.lat, lon: destino.lon }}
                  rotas={alts.map((a) => ({ coords: a.coords }))}
                  selected={rota}
                  onSelect={setRota}
                />
              </div>
            )}



            {!altsLoading && alts.length === 0 && origem && destino && (
              <p className="mt-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                Não foi possível calcular o trajeto. Verifique origem e destino.
              </p>
            )}

            <div className="mt-4 space-y-3">
              {alts.map((r, i) => {
                const h = Math.floor(r.minutos / 60);
                const m = r.minutos % 60;
                return (
                  <button key={i} onClick={() => setRota(i)}
                    className={`flex w-full items-start justify-between rounded-2xl border-2 p-4 text-left transition ${rota === i ? "border-primary bg-gradient-soft" : "border-border bg-card"}`}>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">{h}h {m.toString().padStart(2,"0")}min · {r.km} km</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {r.pedagio ? "Com pedágio" : "Sem pedágio"} · via {r.resumo}
                      </p>
                    </div>
                    {rota === i && <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" />}
                  </button>
                );
              })}

            </div>
            <PrimaryBtn onClick={next} disabled={alts.length === 0}>Continuar</PrimaryBtn>
          </>
        )}

        {step === "paradas" && (
          <>
            <h2 className="text-xl font-bold text-foreground">Adicione cidades de passagem</h2>
            <p className="mt-1 text-sm text-muted-foreground">Apenas cidades entre {origem?.nome} e {destino?.nome}</p>

            {paradas.length > 0 && (
              <ul className="mt-4 space-y-2">
                {paradas.map((p, i) => (
                  <li key={`${p.lat}-${p.lon}`} className="flex items-center justify-between rounded-xl border-2 border-primary bg-gradient-soft p-3.5">
                    <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <MapPin className="h-4 w-4 text-primary" /> {p.nome}
                    </span>
                    <button onClick={() => setParadas(paradas.filter((_, j) => j !== i))}
                      className="rounded-full p-1 text-muted-foreground hover:text-destructive">
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 rounded-2xl border border-dashed border-border bg-card p-4">
              <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary">
                <Plus className="h-4 w-4" /> Adicionar cidade no caminho
              </p>
              <ParadaPicker
                excluir={[origem?.nome, destino?.nome, ...paradas.map((p) => p.nome)].filter(Boolean) as string[]}
                onPick={(p) => setParadas([...paradas, p])}
              />

              {(sugLoading || sugCidades.length > 0) && (
                <div className="mt-4">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                    Principais cidades no trajeto
                  </p>
                  {sugLoading && (
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-3 w-3 animate-spin" /> Buscando cidades...
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {sugCidades
                      .filter((c) => !paradas.some((p) => p.nome === c.nome))
                      .map((c) => (
                        <button
                          key={`${c.lat}-${c.lon}`}
                          onClick={() => setParadas([...paradas, c])}
                          className="flex items-center gap-1 rounded-full border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15"
                        >
                          <Plus className="h-3 w-3" /> {c.nome.split(",")[0]}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>

            {legsWithPrice.length > 1 && (
              <div className="mt-5 rounded-2xl bg-card p-4 shadow-card">
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Trechos</p>
                <ul className="space-y-2">
                  {legsWithPrice.map((l, i) => (
                    <LegRow key={i} from={l.from.nome} to={l.to.nome} km={l.km} price={l.price} color={l.color} />
                  ))}
                </ul>
                <p className="mt-3 text-[11px] text-muted-foreground">Valor proporcional ao preço total (R$ {precoAtual}).</p>
              </div>
            )}

            <PrimaryBtn onClick={next}>Continuar</PrimaryBtn>
          </>
        )}
        {step === "data" && (
          <>
            <h2 className="text-xl font-bold text-foreground">Quando você vai?</h2>
            <input type="date" value={data} min={today} onChange={(e) => setData(e.target.value)}
              className="mt-6 w-full rounded-2xl border-2 border-primary bg-card px-4 py-4 text-center text-2xl font-bold text-gradient-brand outline-none" />
            <PrimaryBtn onClick={next}>Continuar</PrimaryBtn>
          </>
        )}

        {step === "hora" && (
          <>
            <h2 className="text-xl font-bold text-foreground">A que horas você vai buscar?</h2>
            <div className="mt-6 flex items-center justify-center">
              <input type="time" value={hora} onChange={(e) => setHora(e.target.value)}
                className="w-44 rounded-2xl border-2 border-primary bg-card px-4 py-4 text-center text-4xl font-bold text-gradient-brand outline-none" />
            </div>
            <PrimaryBtn onClick={next}>Continuar</PrimaryBtn>
          </>
        )}
        {step === "passageiros" && (
          <>
            <h2 className="text-xl font-bold text-foreground">Quantos passageiros você levará?</h2>
            <div className="mt-6 flex items-center justify-center gap-6">
              <button onClick={() => setPassageiros(Math.max(1, passageiros - 1))}
                className="h-12 w-12 rounded-full bg-secondary text-2xl font-bold text-primary">−</button>
              <span className="w-12 text-center text-4xl font-bold text-gradient-brand">{passageiros}</span>
              <button onClick={() => setPassageiros(Math.min(8, passageiros + 1))}
                className="h-12 w-12 rounded-full bg-gradient-brand text-2xl font-bold text-white">+</button>
            </div>
            <button onClick={() => setConfortoTras(!confortoTras)}
              className={`mt-6 flex w-full items-start gap-3 rounded-2xl border-2 p-4 text-left transition ${confortoTras ? "border-primary bg-gradient-soft" : "border-border bg-card"}`}>
              <Users className="mt-0.5 h-5 w-5 text-primary" />
              <div className="flex-1">
                <p className="font-semibold text-foreground">Até 2 no banco de trás</p>
                <p className="text-xs text-muted-foreground">Pense no conforto, deixe o lugar do meio livre</p>
              </div>
              <div className={`mt-0.5 h-5 w-5 rounded border-2 ${confortoTras ? "border-primary bg-primary" : "border-border"}`}>
                {confortoTras && <Check className="h-4 w-4 text-white" />}
              </div>
            </button>
            <PrimaryBtn onClick={next}>Continuar</PrimaryBtn>
          </>
        )}
        {step === "auto" && (
          <>
            <div className="flex justify-center">
              <div className="rounded-full bg-gradient-brand p-5 shadow-glow">
                <Zap className="h-10 w-10 text-white" />
              </div>
            </div>
            <h2 className="mt-5 text-center text-xl font-bold text-foreground">Ative a Reserva Automática</h2>
            <div className="mt-4 space-y-3">
              <Info icon={<Clock className="text-primary" />} title="Mais praticidade"
                text="Você não precisa analisar cada pedido antes que ele expire" />
              <Info icon={<Users className="text-primary" />} title="Mais passageiros"
                text="Eles preferem ter uma resposta na hora" />
            </div>
            <button onClick={() => { setAutoReserva(true); next(); }}
              className="mt-6 w-full rounded-xl bg-gradient-brand py-3.5 font-semibold text-white shadow-glow">
              Ativar Reserva Automática
            </button>
            <button onClick={() => { setAutoReserva(false); next(); }}
              className="mt-2 w-full rounded-xl py-3 text-sm font-semibold text-primary">
              Analisar cada pedido antes
            </button>
          </>
        )}
        {step === "retorno" && (
          <>
            <div className="flex justify-center">
              <div className="rounded-full bg-gradient-soft p-5">
                <Repeat className="h-10 w-10 text-primary" />
              </div>
            </div>
            <h2 className="mt-5 text-center text-xl font-bold text-foreground">Vai e volta?</h2>
            <p className="mt-1 text-center text-sm text-muted-foreground">Ofereça já sua carona de retorno</p>
            <button onClick={() => { setRetorno(true); next(); }}
              className="mt-6 w-full rounded-xl bg-gradient-brand py-3.5 font-semibold text-white shadow-glow">
              Sim, claro!
            </button>
            <button onClick={() => { setRetorno(false); next(); }}
              className="mt-2 w-full rounded-xl border border-border py-3 text-sm font-semibold text-foreground">
              Não, obrigado
            </button>
          </>
        )}
        {step === "preco" && (
          <>
            <h2 className="text-xl font-bold text-foreground">Defina o preço por passageiro</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Média justa: R$ 100 a cada 300 km. Para {km} km, sugerimos <b>R$ {sug.sugerido}</b>.
            </p>

            <div className="mt-6 rounded-2xl bg-gradient-soft p-6 text-center">
              <DollarSign className="mx-auto h-7 w-7 text-primary" />
              <p className="mt-1 text-4xl font-bold text-gradient-brand">R$ {precoAtual}</p>
              <p className="text-xs text-muted-foreground">total por passageiro · {km} km</p>
            </div>

            <input type="range" min={sug.min} max={sug.max} step={1}
              value={Math.min(sug.max, Math.max(sug.min, precoAtual))}
              onChange={(e) => setTotalProporcional(parseInt(e.target.value))}
              className="mt-5 w-full accent-[var(--primary)]" />
            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
              <span>mín R$ {sug.min}</span>
              <span className="font-semibold text-primary">sugerido R$ {sug.sugerido}</span>
              <span>máx R$ {sug.max}</span>
            </div>

            {precoAtual > sug.sugerido && (
              <p className="mt-3 rounded-xl bg-accent/40 p-3 text-xs text-foreground">
                ⚠️ Acima da média. Passageiros podem preferir caronas mais baratas.
              </p>
            )}

            {legsWithPrice.length > 1 && (
              <div className="mt-6 rounded-2xl bg-card p-4 shadow-card">
                <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Ajuste por trecho</p>
                <p className="mb-3 text-[11px] text-muted-foreground">Mexa em cada trecho dentro do limite. O total atualiza sozinho.</p>
                <ul className="space-y-4">
                  {legsWithPrice.map((l, i) => {
                    const ps = priceSuggestion(l.km);
                    const colorMap = {
                      green: { dot: "bg-green-500", chip: "bg-green-500/15 text-green-700 dark:text-green-400", label: "Ok" },
                      yellow: { dot: "bg-amber-500", chip: "bg-amber-500/15 text-amber-700 dark:text-amber-400", label: "Atenção" },
                      red: { dot: "bg-red-500", chip: "bg-red-500/15 text-red-700 dark:text-red-400", label: "Alto" },
                    }[l.color];
                    return (
                      <li key={i} className="rounded-xl border border-border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${colorMap.dot}`} />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-foreground">{l.from.nome.split(",")[0]} → {l.to.nome.split(",")[0]}</p>
                              <p className="text-[11px] text-muted-foreground">{l.km} km · sugerido R$ {ps.sugerido}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${colorMap.chip}`}>{colorMap.label}</span>
                            <span className="text-sm font-bold text-gradient-brand">R$ {l.price}</span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={ps.min}
                          max={ps.max}
                          step={1}
                          value={Math.min(ps.max, Math.max(ps.min, l.price))}
                          onChange={(e) => setLegPrice(i, parseInt(e.target.value))}
                          className="mt-2 w-full accent-[var(--primary)]"
                        />
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                          <span>R$ {ps.min}</span>
                          <span>R$ {ps.max}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <PrimaryBtn onClick={next}>Continuar</PrimaryBtn>
          </>
        )}
        {step === "comentario" && (
          <>
            <h2 className="text-xl font-bold text-foreground">Tudo pronto para oferecer sua carona?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Adicione um comentário para seus passageiros</p>
            <textarea value={comentario} onChange={(e) => setComentario(e.target.value)}
              rows={5} placeholder="Pode ser flexível em relação ao horário? Está com pouco espaço no carro?"
              className="mt-4 w-full resize-none rounded-2xl border border-border bg-card p-4 text-sm text-foreground outline-none focus:border-primary" />
            {erro && <p className="mt-2 text-sm text-destructive">Erro: {erro}</p>}
            <button onClick={publicar} disabled={publicando}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand py-3.5 font-semibold text-white shadow-glow active:scale-[0.98] disabled:opacity-60">
              {publicando ? <Loader2 className="h-5 w-5 animate-spin" /> : <>Oferecer carona <ArrowRight className="h-5 w-5" /></>}
            </button>
          </>
        )}
        {step === "resumo" && (
          <Resumo origem={origem?.nome || ""} destino={destino?.nome || ""}
            data={data} hora={hora} paradas={paradas.map((p) => p.nome)} autoReserva={autoReserva}
            retorno={retorno} preco={preco ?? 0} km={km} legs={legsWithPrice} />
        )}
      </div>
    </AppShell>
  );
}

function PrimaryBtn({ children, onClick, disabled }: any) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand py-3.5 font-semibold text-white shadow-glow active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100">
      {children} <ArrowRight className="h-5 w-5" />
    </button>
  );
}


function CityPicker({ title, placeholder, onPick }: { title: string; placeholder: string; onPick: (p: Place) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchCities(q);
      setResults(r);
      setLoading(false);
    }, 400);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <>
      <h2 className="text-xl font-bold text-foreground">{title}</h2>
      <div className="relative mt-4">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} autoFocus
          className="w-full rounded-xl border border-border bg-card px-4 py-3 pr-10 text-sm outline-none focus:border-primary" />
        {loading && <Loader2 className="absolute right-3 top-3.5 h-4 w-4 animate-spin text-primary" />}
      </div>
      {results.length > 0 && (
        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-2xl bg-card shadow-card">
          {results.map((o) => (
            <li key={`${o.lat}-${o.lon}`}>
              <button onClick={() => onPick(o)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-muted">
                <MapPin className="h-4 w-4 text-primary" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">{o.nome}</p>
                  <p className="truncate text-xs text-muted-foreground">{o.sub}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!loading && q.length >= 2 && results.length === 0 && (
        <p className="mt-4 text-center text-sm text-muted-foreground">Nenhuma cidade encontrada</p>
      )}
    </>
  );
}

function Calendar({ selected, onSelect }: { selected: string; onSelect: (d: string) => void }) {
  const dias = ["dom","seg","ter","qua","qui","sex","sáb"];
  const datas = Array.from({ length: 30 }, (_, i) => i + 1);
  return (
    <div className="mt-4 rounded-2xl bg-card p-4 shadow-card">
      <p className="mb-3 font-semibold text-foreground">Junho 2026</p>
      <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-muted-foreground">
        {dias.map(d => <span key={d}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {datas.map((d) => {
          const isSel = selected.includes(`${d} de`);
          return (
            <button key={d} onClick={() => onSelect(`${d} de junho`)}
              className={`aspect-square rounded-lg text-sm font-medium transition ${
                isSel ? "bg-gradient-brand text-white shadow-glow" : "text-foreground hover:bg-secondary"
              }`}>{d}</button>
          );
        })}
      </div>
    </div>
  );
}

function Info({ icon, title, text }: any) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-card p-4 shadow-card">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary">{icon}</div>
      <div>
        <p className="font-semibold text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}

function Resumo({ origem, destino, data, hora, paradas, autoReserva, retorno, preco, km, legs }: any) {
  const allStops = [origem, ...paradas, destino];
  const baseHour = parseInt(hora.split(":")[0]);
  const baseMin = parseInt(hora.split(":")[1]);
  return (
    <>
      <div className="rounded-2xl bg-gradient-brand p-5 text-center text-white shadow-glow">
        <CheckCircle2 className="mx-auto h-10 w-10" />
        <p className="mt-2 text-lg font-bold">Carona publicada!</p>
        <p className="text-sm text-white/85">{data} · R$ {preco} por passageiro</p>
      </div>
      {autoReserva && (
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-gradient-soft p-4">
          <Zap className="mt-0.5 h-5 w-5 text-primary" />
          <div>
            <p className="font-semibold text-foreground">Reserva Automática ativada</p>
            <p className="text-xs text-muted-foreground">Passageiros instantaneamente sem aprovação manual</p>
          </div>
        </div>
      )}
      <div className="mt-4 rounded-2xl bg-card p-5 shadow-card">
        <p className="mb-3 text-sm font-bold uppercase tracking-wide text-muted-foreground">{data} · {km} km</p>
        <ol className="relative space-y-4">
          {allStops.map((s: string, i: number) => {
            const mins = i * 30 + baseMin;
            const h = baseHour + Math.floor(mins / 60);
            const m = (mins % 60).toString().padStart(2, "0");
            return (
              <li key={i} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <div className={`h-3 w-3 rounded-full ${i === 0 || i === allStops.length - 1 ? "bg-gradient-brand" : "bg-primary/40"}`} />
                  {i < allStops.length - 1 && <div className="my-1 h-8 w-px bg-border" />}
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{`${h.toString().padStart(2,"0")}:${m}`} · {s}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      {legs && legs.length > 1 && (
        <div className="mt-4 rounded-2xl bg-card p-4 shadow-card">
          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Valor por trecho</p>
          <ul className="space-y-2">
            {legs.map((l: any, i: number) => (
              <LegRow key={i} from={l.from.nome} to={l.to.nome} km={l.km} price={l.price} color={l.color} />
            ))}
          </ul>
        </div>
      )}
      {retorno && (
        <p className="mt-3 text-center text-xs text-muted-foreground">Carona de retorno também será publicada</p>
      )}
      <button className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand py-3.5 font-semibold text-white shadow-glow">
        <Eye className="h-4 w-4" /> Ver carona publicada
      </button>
    </>
  );
}

function ParadaPicker({ excluir, onPick }: { excluir: string[]; onPick: (p: Place) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchCities(q);
      setResults(r.filter((p) => !excluir.includes(p.nome)));
      setLoading(false);
    }, 400);
    return () => clearTimeout(t);
  }, [q, excluir.join("|")]);

  return (
    <>
      <div className="relative">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cidade no caminho"
          className="w-full rounded-xl border border-border bg-background px-4 py-2.5 pr-10 text-sm outline-none focus:border-primary" />
        {loading && <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-primary" />}
      </div>
      {results.length > 0 && (
        <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl bg-background">
          {results.map((o) => (
            <li key={`${o.lat}-${o.lon}`}>
              <button onClick={() => { onPick(o); setQ(""); setResults([]); }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm active:bg-muted">
                <MapPin className="h-4 w-4 text-primary" />
                <span className="flex-1 truncate text-foreground">{o.nome}</span>
                <Plus className="h-4 w-4 text-primary" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function LegRow({ from, to, km, price, color }: { from: string; to: string; km: number; price: number; color: "green" | "yellow" | "red" }) {
  const colorMap = {
    green: { dot: "bg-green-500", chip: "bg-green-500/15 text-green-700 dark:text-green-400", label: "Ok" },
    yellow: { dot: "bg-amber-500", chip: "bg-amber-500/15 text-amber-700 dark:text-amber-400", label: "Atenção" },
    red: { dot: "bg-red-500", chip: "bg-red-500/15 text-red-700 dark:text-red-400", label: "Alto" },
  }[color];
  return (
    <li className="flex items-center justify-between gap-3 rounded-lg border border-border p-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${colorMap.dot}`} />
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">{from} → {to}</p>
          <p className="text-[11px] text-muted-foreground">{km} km</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${colorMap.chip}`}>{colorMap.label}</span>
        <span className="text-sm font-bold text-gradient-brand">R$ {price}</span>
      </div>
    </li>
  );
}

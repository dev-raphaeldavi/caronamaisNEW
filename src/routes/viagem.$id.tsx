import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowLeft, Calendar, Clock, Users, Zap, Repeat, Loader2,
  MessageCircle, CheckCircle2, XCircle, DollarSign, Route as RouteIcon, Crown,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/viagem/$id")({
  head: () => ({ meta: [{ title: "Detalhes da viagem — Carona Mais" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    from: s.from != null ? Number(s.from) : undefined,
    to: s.to != null ? Number(s.to) : undefined,
  }),
  component: ViagemDetalhe,
});

type Stop = { nome: string; lat: number; lon: number };
type Leg = { km: number; preco: number };
type Trecho = { stops: Stop[]; legs: Leg[] };

type Ride = {
  id: string;
  driver_id: string | null;
  driver_nome: string | null;
  origem_nome: string;
  origem_lat: number;
  origem_lon: number;
  destino_nome: string;
  destino_lat: number;
  destino_lon: number;
  data_partida: string;
  hora_partida: string;
  preco: number;
  km_estimado: number;
  passageiros: number;
  paradas: string[] | null;
  trecho: Trecho | null;
  comentario: string | null;
  auto_reserva: boolean;
  retorno: boolean | null;
  conforto_tras: boolean;
};

type Booking = {
  id: string;
  status: string;
  passenger_id: string;
  passenger_nome: string | null;
  segment_origem: string | null;
  segment_destino: string | null;
  segment_preco: number | null;
};

function cityKey(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(",")[0].trim();
}

function ViagemDetalhe() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { user, nome } = useAuth();
  const [ride, setRide] = useState<Ride | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [myBooking, setMyBooking] = useState<Booking | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [busy, setBusy] = useState(false);

  const isDriver = !!user && !!ride && ride.driver_id === user.id;

  async function load() {
    const { data, error } = await supabase.from("rides").select("*").eq("id", id).maybeSingle();
    if (error) setErro(error.message);
    else if (!data) setErro("Viagem não encontrada");
    else setRide(data as Ride);
    setLoading(false);
    if (user) {
      const { data: bs } = await supabase.from("bookings").select("*").eq("ride_id", id);
      const list = (bs as Booking[]) ?? [];
      setBookings(list);
      setMyBooking(list.find((b) => b.passenger_id === user.id) ?? null);
    }
  }

  useEffect(() => { load(); }, [id, user?.id]);

  if (loading) return <AppShell><div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div></AppShell>;
  if (erro || !ride) return <AppShell><div className="p-6"><p className="text-sm text-destructive">{erro}</p><Link to="/" className="mt-4 inline-block text-sm font-semibold text-primary">← Voltar</Link></div></AppShell>;

  const paradas = ride.paradas ?? [];
  const trajeto = [ride.origem_nome, ...paradas, ride.destino_nome];

  // Compute segment from search params (or from full ride)
  const fallbackStops = trajeto.map((n) => ({ nome: n, lat: 0, lon: 0 }));
  const stops = ride.trecho?.stops?.length ? ride.trecho.stops : fallbackStops;
  const nLegs = Math.max(1, stops.length - 1);
  const legs = ride.trecho?.legs?.length
    ? ride.trecho.legs
    : Array.from({ length: nLegs }, () => ({ km: ride.km_estimado / nLegs, preco: ride.preco / nLegs }));
  const fromIdx = Math.max(0, Math.min(stops.length - 2, search.from ?? 0));
  const toIdx = Math.max(fromIdx + 1, Math.min(stops.length - 1, search.to ?? stops.length - 1));
  const segLegs = legs.slice(fromIdx, toIdx);
  const segOrigem = stops[fromIdx].nome;
  const segDestino = stops[toIdx].nome;
  const segKm = Math.round(segLegs.reduce((s, l) => s + (l.km || 0), 0));
  const segPreco = Math.round(segLegs.reduce((s, l) => s + (l.preco || 0), 0));
  const isSegment = fromIdx !== 0 || toIdx !== stops.length - 1;

  async function solicitar() {
    if (!user || !ride) return;
    if (!ride.driver_id) { setErro("Esta viagem é antiga e não tem motorista associado. Peça para o motorista publicar novamente."); return; }
    setBusy(true);
    const { data, error } = await supabase.from("bookings").insert({
      ride_id: ride.id, driver_id: ride.driver_id,
      passenger_id: user.id, passenger_nome: nome ?? user.email,
      status: ride.auto_reserva ? "aprovada" : "pendente",
      segment_origem: segOrigem, segment_destino: segDestino, segment_preco: segPreco,
    }).select("*").single();
    setBusy(false);
    if (error) { setErro(error.message); return; }
    setMyBooking(data as Booking);
  }

  async function decidir(bookingId: string, status: "aprovada" | "recusada") {
    setBusy(true);
    await supabase.from("bookings").update({ status }).eq("id", bookingId);
    setBusy(false);
    load();
  }


  return (
    <AppShell>
      <div className="bg-gradient-brand px-4 pb-8 pt-6 text-white shadow-glow">
        <div className="flex items-center justify-between">
          <button onClick={() => navigate({ to: "/" })} className="rounded-full bg-white/20 p-2">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <p className="text-sm font-semibold">{isDriver ? "Sua viagem" : "Detalhes da viagem"}</p>
          <span className="w-9" />
        </div>
        <div className="mt-5">
          <p className="text-xs uppercase tracking-wide text-white/75">{ride.data_partida}</p>
          <p className="mt-1 text-xl font-bold">{segOrigem} → {segDestino}</p>
          {isSegment && (
            <p className="mt-1 text-[11px] text-white/80">Trecho da viagem {ride.origem_nome} → {ride.destino_nome}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <Tag><Clock className="h-3 w-3" /> {ride.hora_partida}</Tag>
            <Tag><RouteIcon className="h-3 w-3" /> {segKm} km</Tag>
            <Tag><Users className="h-3 w-3" /> {ride.passageiros} lugares</Tag>
          </div>
        </div>
      </div>

      <div className="-mt-4 space-y-4 px-4">
        <div className="rounded-2xl bg-card p-4 shadow-card flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-brand text-sm font-bold text-white">
            {(ride.driver_nome ?? "M")[0].toUpperCase()}
          </div>
          <div className="flex-1">
            <p className="text-xs text-muted-foreground">Motorista</p>
            <p className="font-semibold text-foreground flex items-center gap-1">
              {ride.driver_nome ?? "—"} <Crown className="h-3.5 w-3.5 text-primary" />
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-card p-5 shadow-card">
          <p className="mb-4 text-xs font-bold uppercase tracking-wide text-muted-foreground">Trajeto</p>
          <ol className="space-y-4">
            {trajeto.map((s, i) => (
              <li key={i} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <div className={`h-3 w-3 rounded-full ${i === 0 || i === trajeto.length - 1 ? "bg-gradient-brand" : "bg-primary/40"}`} />
                  {i < trajeto.length - 1 && <div className="my-1 h-8 w-px bg-border" />}
                </div>
                <p className="text-sm font-semibold text-foreground">{s}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-2xl bg-card p-5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <DollarSign className="h-4 w-4 text-primary" /> Preço por passageiro
            </span>
            <span className="text-2xl font-bold text-gradient-brand">R$ {segPreco}</span>
          </div>
          {isSegment && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Proporcional ao trecho ({segKm} km de {ride.km_estimado} km da viagem completa — R$ {ride.preco})
            </p>
          )}
        </div>

        <div className="space-y-2">
          {ride.auto_reserva && <Feature icon={<Zap className="h-4 w-4 text-primary" />} text="Reserva automática" />}
          {ride.retorno && <Feature icon={<Repeat className="h-4 w-4 text-primary" />} text="Tem retorno disponível" />}
        </div>

        {ride.comentario && (
          <div className="rounded-2xl bg-gradient-soft p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Mensagem do motorista</p>
            <p className="mt-1 text-sm text-foreground">{ride.comentario}</p>
          </div>
        )}

        {/* Passageiro: ações */}
        {!isDriver && (
          myBooking ? (
            <div className="space-y-3 rounded-2xl bg-card p-5 shadow-card">
              <StatusBadge status={myBooking.status} />
              <Link to="/chat/$bookingId" params={{ bookingId: myBooking.id }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand py-3 font-semibold text-white shadow-glow">
                <MessageCircle className="h-4 w-4" /> Falar com {ride.driver_nome ?? "motorista"}
              </Link>
            </div>
          ) : (
            <button onClick={solicitar} disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand py-3.5 font-semibold text-white shadow-glow disabled:opacity-60">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <>Solicitar vaga <Calendar className="h-5 w-5" /></>}
            </button>
          )
        )}

        {/* Motorista: passageiros aprovados + solicitações */}
        {isDriver && (() => {
          const aprovados = bookings.filter((b) => b.status === "aprovada");
          const pendentes = bookings.filter((b) => b.status === "pendente");
          const recusados = bookings.filter((b) => b.status === "recusada");
          return (
            <>
              <div className="rounded-2xl bg-card p-5 shadow-card">
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Passageiros ({aprovados.length}/{ride.passageiros})
                </p>
                {aprovados.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum passageiro confirmado ainda.</p>
                ) : (
                  <ul className="space-y-3">
                    {aprovados.map((b) => (
                      <li key={b.id} className="flex items-center gap-3 rounded-xl bg-gradient-soft p-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-brand text-sm font-bold text-white shadow-glow">
                          {(b.passenger_nome ?? "P")[0].toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="truncate font-semibold text-foreground">{b.passenger_nome ?? "Passageiro"}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {b.segment_origem ?? ride.origem_nome} → {b.segment_destino ?? ride.destino_nome}
                            {b.segment_preco != null && <> · R$ {Math.round(Number(b.segment_preco))}</>}
                          </p>
                        </div>
                        <Link to="/chat/$bookingId" params={{ bookingId: b.id }}
                          className="rounded-full bg-gradient-brand p-2 text-white shadow-glow">
                          <MessageCircle className="h-4 w-4" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl bg-card p-5 shadow-card">
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Solicitações ({pendentes.length})
                </p>
                {pendentes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Sem solicitações pendentes.</p>
                ) : (
                  <ul className="space-y-3">
                    {pendentes.map((b) => (
                      <li key={b.id} className="rounded-xl border border-border p-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-semibold text-foreground">{b.passenger_nome ?? "Passageiro"}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {b.segment_origem ?? ride.origem_nome} → {b.segment_destino ?? ride.destino_nome}
                              {b.segment_preco != null && <> · R$ {Math.round(Number(b.segment_preco))}</>}
                            </p>
                          </div>
                          <Link to="/chat/$bookingId" params={{ bookingId: b.id }}
                            className="rounded-full bg-secondary p-2 text-primary">
                            <MessageCircle className="h-4 w-4" />
                          </Link>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <button onClick={() => decidir(b.id, "aprovada")} disabled={busy}
                            className="flex items-center justify-center gap-1 rounded-lg bg-gradient-brand py-2 text-xs font-semibold text-white">
                            <CheckCircle2 className="h-4 w-4" /> Aprovar
                          </button>
                          <button onClick={() => decidir(b.id, "recusada")} disabled={busy}
                            className="flex items-center justify-center gap-1 rounded-lg border border-destructive py-2 text-xs font-semibold text-destructive">
                            <XCircle className="h-4 w-4" /> Recusar
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {recusados.length > 0 && (
                  <p className="mt-3 text-[11px] text-muted-foreground">{recusados.length} recusada(s)</p>
                )}
              </div>
            </>
          );
        })()}
      </div>
    </AppShell>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: any = {
    pendente: ["Aguardando aprovação do motorista", "bg-amber-500/15 text-amber-700 dark:text-amber-400"],
    aprovada: ["Reserva aprovada ✓", "bg-green-500/15 text-green-700 dark:text-green-400"],
    recusada: ["Reserva recusada", "bg-destructive/15 text-destructive"],
  };
  const [t, c] = map[status] ?? [status, "bg-secondary text-foreground"];
  return <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${c}`}>{t}</span>;
}
function Tag({ children }: any) { return <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 backdrop-blur">{children}</span>; }
function Feature({ icon, text }: any) {
  return <div className="flex items-center gap-3 rounded-xl bg-card p-3 shadow-card">
    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary">{icon}</div>
    <p className="text-sm font-medium text-foreground">{text}</p>
  </div>;
}

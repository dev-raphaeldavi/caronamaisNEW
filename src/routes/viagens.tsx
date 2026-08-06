import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Car, ArrowRight, Loader2, MapPin } from "lucide-react";
import { AppShell, GradientHeader } from "@/components/AppShell";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/viagens")({
  head: () => ({ meta: [{ title: "Suas viagens — Carona Mais" }] }),
  component: Viagens,
});

type Ride = {
  id: string;
  origem_nome: string;
  destino_nome: string;
  data_partida: string;
  hora_partida: string;
  preco: number;
  km_estimado: number;
};

type Booking = {
  id: string;
  status: string;
  ride: Ride | null;
};

function Viagens() {
  const { user } = useAuth();
  const [tab, setTab] = useState<"ofereci" | "reservei">("ofereci");
  const [oferecidas, setOferecidas] = useState<Ride[] | null>(null);
  const [reservadas, setReservadas] = useState<Booking[] | null>(null);

  useEffect(() => {
    if (!user) return;
    supabase.from("rides").select("id,origem_nome,destino_nome,data_partida,hora_partida,preco,km_estimado")
      .eq("driver_id", user.id).order("data_partida", { ascending: false })
      .then(({ data }) => setOferecidas((data as Ride[]) ?? []));
    supabase.from("bookings").select("id,status,ride:rides(id,origem_nome,destino_nome,data_partida,hora_partida,preco,km_estimado)")
      .eq("passenger_id", user.id).order("created_at", { ascending: false })
      .then(({ data }) => setReservadas((data as any) ?? []));
  }, [user?.id]);

  return (
    <AppShell>
      <GradientHeader title="Suas viagens" subtitle="Caronas que você ofereceu e reservou" />
      <div className="-mt-6 space-y-4 px-4">
        <div className="flex rounded-full bg-secondary p-1">
          {([["ofereci","Ofereci"],["reservei","Reservei"]] as const).map(([k,l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${
                tab === k ? "bg-gradient-brand text-white shadow-glow" : "text-muted-foreground"
              }`}>{l}</button>
          ))}
        </div>

        {tab === "ofereci" ? (
          oferecidas === null ? <Spinner /> :
          oferecidas.length === 0 ? <Empty msg="Você ainda não ofereceu caronas" cta /> :
          <List>
            {oferecidas.map((r) => <RideCard key={r.id} r={r} />)}
          </List>
        ) : (
          reservadas === null ? <Spinner /> :
          reservadas.length === 0 ? <Empty msg="Você ainda não reservou caronas" /> :
          <List>
            {reservadas.map((b) => b.ride && (
              <RideCard key={b.id} r={b.ride} status={b.status} />
            ))}
          </List>
        )}
      </div>
    </AppShell>
  );
}

function Spinner() { return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>; }

function Empty({ msg, cta }: { msg: string; cta?: boolean }) {
  return (
    <div className="rounded-2xl bg-card p-6 text-center shadow-card">
      <Car className="mx-auto h-8 w-8 text-primary" />
      <p className="mt-2 text-sm font-semibold text-foreground">{msg}</p>
      {cta && (
        <Link to="/oferecer" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-brand px-4 py-2.5 text-sm font-semibold text-white shadow-glow">
          Oferecer carona <ArrowRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}

function List({ children }: any) { return <div className="space-y-3">{children}</div>; }

function RideCard({ r, status }: { r: any; status?: string }) {
  const cor =
    status === "aprovada" ? "bg-green-500/15 text-green-700 dark:text-green-400" :
    status === "recusada" ? "bg-destructive/15 text-destructive" :
    "bg-amber-500/15 text-amber-700 dark:text-amber-400";
  return (
    <Link to="/viagem/$id" params={{ id: r.id }}
      className="block rounded-2xl bg-card p-4 shadow-card transition active:scale-[0.99]">
      <div className="flex items-start gap-4">
        <div className="flex flex-col items-center pt-1">
          <div className="h-2.5 w-2.5 rounded-full bg-primary" />
          <div className="my-1 h-10 w-px bg-border" />
          <div className="h-2.5 w-2.5 rounded-full bg-primary-glow" />
        </div>
        <div className="flex-1">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-foreground">{r.hora_partida} · {r.origem_nome}</p>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-primary">{r.km_estimado} km</span>
          </div>
          <p className="mt-7 flex items-center gap-1 font-semibold text-foreground">
            <MapPin className="h-3.5 w-3.5 text-primary-glow" /> {r.destino_nome}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
        <span className="text-xs text-muted-foreground">{r.data_partida}</span>
        <div className="flex items-center gap-2">
          {status && <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${cor}`}>{status}</span>}
          <span className="text-sm font-bold text-gradient-brand">R$ {r.preco}</span>
        </div>
      </div>
    </Link>
  );
}

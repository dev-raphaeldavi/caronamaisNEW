import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, MessageCircle } from "lucide-react";
import { AppShell, GradientHeader } from "@/components/AppShell";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useUnread } from "@/lib/useUnread";


export const Route = createFileRoute("/mensagens")({
  head: () => ({ meta: [{ title: "Mensagens — Carona Mais" }] }),
  component: Mensagens,
});

type Item = {
  id: string;
  status: string;
  passenger_id: string;
  passenger_nome: string | null;
  ride: { id: string; driver_id: string; driver_nome: string | null; origem_nome: string; destino_nome: string; data_partida: string } | null;
};

function Mensagens() {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const { counts } = useUnread();

  useEffect(() => {
    if (!user) return;
    supabase.from("bookings").select(`
      id,status,passenger_id,passenger_nome,
      ride:rides(id,driver_id,driver_nome,origem_nome,destino_nome,data_partida)
    `).order("created_at", { ascending: false })
      .then(({ data }) => setItems((data as any) ?? []));
  }, [user?.id]);

  return (
    <AppShell>
      <GradientHeader title="Caixa de entrada" subtitle="Suas conversas com motoristas e passageiros" />
      <div className="-mt-6 overflow-hidden rounded-t-3xl bg-card min-h-[60vh]">
        {items === null ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            <MessageCircle className="mx-auto h-8 w-8 text-primary" />
            <p className="mt-2">Nenhuma conversa ainda. Reserve ou ofereça uma carona.</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((b) => {
              const ride = b.ride;
              if (!ride) return null;
              const sou_motorista = ride.driver_id === user!.id;
              const outro = sou_motorista ? (b.passenger_nome ?? "Passageiro") : (ride.driver_nome ?? "Motorista");
              const naoLidas = counts[b.id] ?? 0;
              return (
                <li key={b.id}>
                  <Link to="/chat/$bookingId" params={{ bookingId: b.id }}
                    className="flex items-center gap-3 px-4 py-3 active:bg-muted">
                    <div className="relative flex h-11 w-11 items-center justify-center rounded-full bg-gradient-brand text-sm font-bold text-white">
                      {outro[0].toUpperCase()}
                      {naoLidas > 0 && (
                        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white ring-2 ring-card">
                          {naoLidas > 99 ? "99+" : naoLidas}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <p className={`truncate font-semibold ${naoLidas > 0 ? "text-foreground" : "text-foreground"}`}>{outro}</p>
                        <span className="ml-2 shrink-0 text-[10px] text-muted-foreground">{ride.data_partida}</span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{ride.origem_nome} → {ride.destino_nome}</p>
                      <p className="mt-0.5 text-[10px] font-semibold text-primary">{b.status}</p>
                    </div>
                  </Link>
                </li>
              );
            })}

          </ul>
        )}
      </div>
    </AppShell>
  );
}

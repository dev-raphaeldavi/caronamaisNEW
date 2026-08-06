import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LogOut, Mail, Edit3, Check, Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

export const Route = createFileRoute("/perfil")({
  head: () => ({ meta: [{ title: "Perfil — Carona Mais" }] }),
  component: Perfil,
});

function Perfil() {
  const { user, nome, signOut } = useAuth();
  const navigate = useNavigate();
  const [editar, setEditar] = useState(false);
  const [novoNome, setNovoNome] = useState("");
  const [stats, setStats] = useState({ ofereci: 0, reservei: 0 });
  const [salvando, setSalvando] = useState(false);

  useEffect(() => { setNovoNome(nome ?? ""); }, [nome]);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      supabase.from("rides").select("id", { count: "exact", head: true }).eq("driver_id", user.id),
      supabase.from("bookings").select("id", { count: "exact", head: true }).eq("passenger_id", user.id),
    ]).then(([a, b]) => setStats({ ofereci: a.count ?? 0, reservei: b.count ?? 0 }));
  }, [user?.id]);

  async function salvar() {
    if (!user || !novoNome.trim()) return;
    setSalvando(true);
    await supabase.from("profiles").upsert({ id: user.id, nome: novoNome.trim() });
    setSalvando(false);
    setEditar(false);
    location.reload();
  }

  async function sair() {
    await signOut();
    navigate({ to: "/auth" });
  }

  return (
    <AppShell>
      <div className="bg-gradient-brand px-5 pb-20 pt-10 text-white shadow-glow">
        <h1 className="text-2xl font-bold tracking-tight">{nome ? `Olá, ${nome.split(" ")[0]}!` : "Perfil"}</h1>
        <p className="mt-1 text-sm text-white/85">Sua conta no Carona Mais</p>
      </div>
      <div className="-mt-14 px-4">
        <div className="rounded-2xl bg-card p-5 shadow-card">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-brand text-2xl font-bold text-white shadow-glow">
              {(nome ?? user?.email ?? "?")[0].toUpperCase()}
            </div>
            <div className="flex-1">
              {editar ? (
                <div className="flex items-center gap-2">
                  <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)}
                    className="flex-1 rounded-lg border border-primary bg-card px-2 py-1 text-sm outline-none" />
                  <button onClick={salvar} disabled={salvando} className="rounded-lg bg-gradient-brand p-2 text-white">
                    {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-lg font-bold text-foreground flex items-center gap-2">
                    {nome ?? "Sem nome"}
                    <button onClick={() => setEditar(true)}><Edit3 className="h-3.5 w-3.5 text-primary" /></button>
                  </p>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Mail className="h-3 w-3" /> {user?.email}
                  </p>
                </>
              )}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-gradient-soft p-3">
              <p className="text-lg font-bold text-gradient-brand">{stats.ofereci}</p>
              <p className="text-xs text-muted-foreground">Caronas oferecidas</p>
            </div>
            <div className="rounded-xl bg-gradient-soft p-3">
              <p className="text-lg font-bold text-gradient-brand">{stats.reservei}</p>
              <p className="text-xs text-muted-foreground">Caronas reservadas</p>
            </div>
          </div>
        </div>

        <button onClick={sair}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-destructive py-3 text-sm font-semibold text-destructive">
          <LogOut className="h-4 w-4" /> Sair da conta
        </button>
      </div>
    </AppShell>
  );
}

import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Loader2, Shield, Users, Car, DollarSign, TrendingUp, Search, Trash2, AlertTriangle, ArrowLeft, Activity, MapPin } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useIsAdmin } from "@/lib/useIsAdmin";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin — Carona Mais" }] }),
  component: AdminPage,
});

type Ride = {
  id: string; driver_id: string; origem: string; destino: string;
  data_partida: string; preco: number; km_estimado: number;
  vagas: number; created_at: string;
};
type Profile = { id: string; nome: string | null; created_at?: string };
type Booking = { id: string; ride_id: string; passenger_id: string; status: string; created_at: string };

const idSeguro = (valor?: string | null) => String(valor ?? "");

const cidadeCurta = (valor?: string | null) => {
  const texto = String(valor ?? "").trim();
  return texto ? texto.split(",")[0] : "Cidade não informada";
};

const dataSegura = (valor?: string | null) => {
  const data = valor ? new Date(valor) : null;
  return data && !Number.isNaN(data.getTime()) ? data : null;
};

const diaGrafico = (valor?: string | null) => dataSegura(valor)?.toISOString().slice(5, 10) ?? "Sem data";

function AdminPage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return <div className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  return <AdminInner />;
}

function AdminInner() {
  const { loading: authLoading, user } = useAuth();
  const { isAdmin, loading } = useIsAdmin();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"dashboard" | "rides" | "users">("dashboard");
  const [rides, setRides] = useState<Ride[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [busca, setBusca] = useState("");
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!authLoading && !user) navigate({ to: "/auth" });
  }, [authLoading, user]);

  useEffect(() => {
    if (!isAdmin) return;
    setCarregando(true);
    (async () => {
      const [r, p, b] = await Promise.all([
        supabase.from("rides").select("*").order("created_at", { ascending: false }),
        supabase.from("profiles").select("*"),
        supabase.from("bookings").select("*"),
      ]);
      setRides((r.data as Ride[]) ?? []);
      setProfiles((p.data as Profile[]) ?? []);
      setBookings((b.data as Booking[]) ?? []);
      setCarregando(false);
    })();
  }, [isAdmin]);

  const nomeMap = useMemo(() => {
    const m = new Map<string, string>();
    profiles.forEach(p => {
      const id = idSeguro(p.id);
      if (id) m.set(id, p.nome ?? "—");
    });
    return m;
  }, [profiles]);

  const metricas = useMemo(() => {
    const totalKm = rides.reduce((s, r) => s + (r.km_estimado || 0), 0);
    const totalReceita = rides.reduce((s, r) => s + Number(r.preco || 0) * (r.vagas || 0), 0);
    const aprovadas = bookings.filter(b => b.status === "approved").length;
    const pendentes = bookings.filter(b => b.status === "pending").length;
    return {
      totalRides: rides.length,
      totalUsers: profiles.length,
      totalBookings: bookings.length,
      totalKm: Math.round(totalKm),
      totalReceita,
      aprovadas, pendentes,
      ticketMedio: rides.length ? totalReceita / rides.length : 0,
    };
  }, [rides, profiles, bookings]);

  const seriePorDia = useMemo(() => {
    const map = new Map<string, { dia: string; caronas: number; reservas: number }>();
    rides.forEach(r => {
      const k = diaGrafico(r.created_at);
      const cur = map.get(k) ?? { dia: k, caronas: 0, reservas: 0 };
      cur.caronas++; map.set(k, cur);
    });
    bookings.forEach(b => {
      const k = diaGrafico(b.created_at);
      const cur = map.get(k) ?? { dia: k, caronas: 0, reservas: 0 };
      cur.reservas++; map.set(k, cur);
    });
    return [...map.values()].sort((a, b) => a.dia.localeCompare(b.dia)).slice(-14);
  }, [rides, bookings]);

  const topRotas = useMemo(() => {
    const map = new Map<string, number>();
    rides.forEach(r => {
      const k = `${cidadeCurta(r.origem)} → ${cidadeCurta(r.destino)}`;
      map.set(k, (map.get(k) ?? 0) + 1);
    });
    return [...map.entries()].map(([rota, n]) => ({ rota, n })).sort((a, b) => b.n - a.n).slice(0, 6);
  }, [rides]);

  const statusPie = useMemo(() => {
    const c = { approved: 0, pending: 0, rejected: 0 };
    bookings.forEach(b => { c[b.status as keyof typeof c] = (c[b.status as keyof typeof c] ?? 0) + 1; });
    return [
      { name: "Aprovadas", value: c.approved, fill: "hsl(142 76% 45%)" },
      { name: "Pendentes", value: c.pending, fill: "hsl(45 95% 55%)" },
      { name: "Rejeitadas", value: c.rejected, fill: "hsl(0 75% 60%)" },
    ];
  }, [bookings]);

  const topMotoristas = useMemo(() => {
    const map = new Map<string, number>();
    rides.forEach(r => {
      const id = idSeguro(r.driver_id);
      if (id) map.set(id, (map.get(id) ?? 0) + 1);
    });
    return [...map.entries()].map(([id, n]) => ({ nome: nomeMap.get(id) || id.slice(0, 6) || "Motorista", n }))
      .sort((a, b) => b.n - a.n).slice(0, 5);
  }, [rides, nomeMap]);

  async function excluirRide(id: string) {
    if (!confirm("Excluir esta carona definitivamente?")) return;
    await supabase.from("bookings").delete().eq("ride_id", id);
    await supabase.from("rides").delete().eq("id", id);
    setRides(rs => rs.filter(r => r.id !== id));
  }

  if (loading || authLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-sm text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="mt-3 text-xl font-bold">Acesso restrito</h1>
          <p className="mt-1 text-sm text-muted-foreground">Você não tem permissão para acessar esta área.</p>
          <Link to="/" className="mt-4 inline-block rounded-lg bg-gradient-brand px-4 py-2 text-sm font-semibold text-white">Voltar</Link>
        </div>
      </div>
    );
  }

  const ridesFiltradas = rides.filter(r => {
    const q = busca.toLowerCase();
    return !q || String(r.origem ?? "").toLowerCase().includes(q) || String(r.destino ?? "").toLowerCase().includes(q) || (nomeMap.get(idSeguro(r.driver_id)) ?? "").toLowerCase().includes(q);
  });
  const usersFiltrados = profiles.filter(p => !busca || (p.nome ?? "").toLowerCase().includes(busca.toLowerCase()) || idSeguro(p.id).includes(busca));

  return (
    <div className="min-h-screen bg-background pb-24">
      {/* Header */}
      <div className="relative overflow-hidden bg-gradient-brand px-5 pb-10 pt-8 text-white shadow-glow">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-20 -left-10 h-48 w-48 rounded-full bg-white/10 blur-3xl" />
        <Link to="/" className="relative inline-flex items-center gap-1 text-xs text-white/80"><ArrowLeft className="h-3 w-3" /> voltar</Link>
        <div className="relative mt-2 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
            <Shield className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Painel Admin</h1>
            <p className="text-xs text-white/85">Controle total · Carona Mais</p>
          </div>
        </div>
        <div className="relative mt-6 flex gap-2 overflow-x-auto">
          {[
            { k: "dashboard", l: "Métricas", i: Activity },
            { k: "rides", l: "Caronas", i: Car },
            { k: "users", l: "Usuários", i: Users },
          ].map(t => (
            <button key={t.k} onClick={() => setTab(t.k as any)}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition ${tab === t.k ? "bg-white text-primary" : "bg-white/15 text-white"}`}>
              <t.i className="h-3.5 w-3.5" /> {t.l}
            </button>
          ))}
        </div>
      </div>

      <div className="-mt-6 px-4">
        {carregando ? (
          <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        ) : tab === "dashboard" ? (
          <div className="space-y-4">
            {/* KPI cards */}
            <div className="grid grid-cols-2 gap-3">
              <KpiCard icon={Car} label="Caronas" value={metricas.totalRides.toString()} accent="from-purple-500 to-fuchsia-500" />
              <KpiCard icon={Users} label="Usuários" value={metricas.totalUsers.toString()} accent="from-violet-500 to-purple-600" />
              <KpiCard icon={TrendingUp} label="Reservas" value={metricas.totalBookings.toString()} sub={`${metricas.aprovadas} aprov.`} accent="from-indigo-500 to-purple-500" />
              <KpiCard icon={DollarSign} label="GMV potencial" value={`R$ ${metricas.totalReceita.toFixed(0)}`} sub={`média R$ ${metricas.ticketMedio.toFixed(0)}`} accent="from-fuchsia-500 to-purple-600" />
            </div>

            <Card title="Atividade — últimos 14 dias">
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={seriePorDia}>
                  <defs>
                    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(270 80% 60%)" stopOpacity={0.8} />
                      <stop offset="95%" stopColor="hsl(270 80% 60%)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(300 80% 65%)" stopOpacity={0.8} />
                      <stop offset="95%" stopColor="hsl(300 80% 65%)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(0 0% 90%)" />
                  <XAxis dataKey="dia" fontSize={10} />
                  <YAxis fontSize={10} allowDecimals={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid hsl(270 50% 90%)" }} />
                  <Area type="monotone" dataKey="caronas" stroke="hsl(270 80% 60%)" fill="url(#g1)" strokeWidth={2} />
                  <Area type="monotone" dataKey="reservas" stroke="hsl(300 80% 65%)" fill="url(#g2)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </Card>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card title="Status das reservas">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={statusPie} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={4}>
                      {statusPie.map((e, i) => <Cell key={i} fill={e.fill} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="mt-1 flex justify-center gap-3 text-[11px]">
                  {statusPie.map(s => (
                    <span key={s.name} className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full" style={{ background: s.fill }} />{s.name}: {s.value}
                    </span>
                  ))}
                </div>
              </Card>

              <Card title="Top rotas">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={topRotas} layout="vertical" margin={{ left: 8 }}>
                    <XAxis type="number" hide />
                    <YAxis dataKey="rota" type="category" fontSize={10} width={120} />
                    <Tooltip />
                    <Bar dataKey="n" radius={[0, 8, 8, 0]} fill="hsl(270 80% 60%)" />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
            </div>

            <Card title="Top motoristas">
              <div className="space-y-2">
                {topMotoristas.length === 0 && <p className="text-center text-xs text-muted-foreground">Sem dados ainda.</p>}
                {topMotoristas.map((m, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-brand text-xs font-bold text-white">{i + 1}</div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold">{m.nome}</p>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-gradient-brand" style={{ width: `${(m.n / topMotoristas[0].n) * 100}%` }} />
                      </div>
                    </div>
                    <span className="text-sm font-bold text-primary">{m.n}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Quilometragem total">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-4xl font-bold text-gradient-brand">{metricas.totalKm.toLocaleString("pt-BR")}</p>
                  <p className="text-xs text-muted-foreground">km ofertados na plataforma</p>
                </div>
                <MapPin className="h-10 w-10 text-primary/40" />
              </div>
            </Card>
          </div>
        ) : tab === "rides" ? (
          <div className="space-y-3">
            <BuscaInput value={busca} onChange={setBusca} placeholder="Buscar por cidade ou motorista..." />
            {ridesFiltradas.map(r => (
              <div key={r.id} className="rounded-2xl bg-card p-4 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground">{dataSegura(r.data_partida)?.toLocaleString("pt-BR") ?? "Data não informada"}</p>
                    <p className="mt-0.5 text-sm font-semibold">{cidadeCurta(r.origem)} → {cidadeCurta(r.destino)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">por <span className="font-medium text-foreground">{nomeMap.get(idSeguro(r.driver_id)) ?? "—"}</span></p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-bold text-gradient-brand">R$ {Number(r.preco).toFixed(2)}</p>
                    <p className="text-[10px] text-muted-foreground">{r.km_estimado} km · {r.vagas} vagas</p>
                  </div>
                </div>
                <div className="mt-3 flex gap-2">
                  <Link to="/viagem/$id" params={{ id: r.id }} className="flex-1 rounded-lg border border-primary py-1.5 text-center text-xs font-semibold text-primary">Auditar</Link>
                  <button onClick={() => excluirRide(r.id)} className="rounded-lg bg-destructive/10 px-3 py-1.5 text-xs font-semibold text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            ))}
            {ridesFiltradas.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma carona.</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <BuscaInput value={busca} onChange={setBusca} placeholder="Buscar usuário..." />
            {usersFiltrados.map(p => {
              const profileId = idSeguro(p.id);
              const nOfer = rides.filter(r => idSeguro(r.driver_id) === profileId).length;
              const nRes = bookings.filter(b => idSeguro(b.passenger_id) === profileId).length;
              return (
                <div key={profileId || p.nome || Math.random()} className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-brand text-sm font-bold text-white">
                    {(p.nome ?? "?")[0].toUpperCase()}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold">{p.nome ?? "Sem nome"}</p>
                    <p className="text-[10px] text-muted-foreground">{profileId ? `${profileId.slice(0, 8)}…` : "sem id"}</p>
                  </div>
                  <div className="text-right text-[10px] text-muted-foreground">
                    <p><span className="font-bold text-primary">{nOfer}</span> caronas</p>
                    <p><span className="font-bold text-primary">{nRes}</span> reservas</p>
                  </div>
                </div>
              );
            })}
            {usersFiltrados.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nenhum usuário.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, sub, accent }: { icon: any; label: string; value: string; sub?: string; accent: string }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-card p-4 shadow-card">
      <div className={`absolute -right-6 -top-6 h-20 w-20 rounded-full bg-gradient-to-br ${accent} opacity-20 blur-2xl`} />
      <Icon className="h-4 w-4 text-primary" />
      <p className="mt-2 text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-2xl font-bold text-foreground">{value}</p>
      {sub && <p className="mt-0.5 text-[10px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-card p-4 shadow-card">
      <h3 className="mb-3 text-sm font-bold text-foreground">{title}</h3>
      {children}
    </div>
  );
}

function BuscaInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full rounded-xl border border-border bg-card py-2.5 pl-10 pr-3 text-sm outline-none focus:border-primary" />
    </div>
  );
}

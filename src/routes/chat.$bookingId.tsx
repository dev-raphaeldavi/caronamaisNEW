import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Send, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/chat/$bookingId")({
  ssr: false,
  head: () => ({ meta: [{ title: "Chat — Carona Mais" }] }),
  component: Chat,
});


type Msg = { id: string; sender_id: string; sender_nome: string | null; text: string; created_at: string };

function Chat() {
  const { bookingId } = Route.useParams();
  const navigate = useNavigate();
  const { user, nome } = useAuth();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<{ outro: string; rota: string; status: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const [souMotorista, setSouMotorista] = useState(false);

  async function markRead(isDriver: boolean) {
    const field = isDriver ? "last_read_driver" : "last_read_passenger";
    await supabase.from("bookings").update({ [field]: new Date().toISOString() }).eq("id", bookingId);
  }

  async function load() {
    const { data: bk } = await supabase.from("bookings").select(`
      status,passenger_id,passenger_nome,
      ride:rides(driver_id,driver_nome,origem_nome,destino_nome)
    `).eq("id", bookingId).maybeSingle();
    let isDriver = false;
    if (bk && user) {
      const r: any = (bk as any).ride;
      isDriver = r?.driver_id === user.id;
      setSouMotorista(isDriver);
      setInfo({
        outro: isDriver ? ((bk as any).passenger_nome ?? "Passageiro") : (r?.driver_nome ?? "Motorista"),
        rota: `${r?.origem_nome} → ${r?.destino_nome}`,
        status: (bk as any).status,
      });
    }
    const { data } = await supabase.from("messages").select("id,sender_id,sender_nome,created_at,text:conteudo").eq("booking_id", bookingId).order("created_at", { ascending: true });
    setMsgs((data as Msg[]) ?? []);
    setLoading(false);
    markRead(isDriver);
  }

  useEffect(() => { load(); }, [bookingId]);

  useEffect(() => {
    const ch = supabase.channel(`msg-${bookingId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `booking_id=eq.${bookingId}` },
        (p) => {
          const r: any = p.new;
          const nm: Msg = { id: r.id, sender_id: r.sender_id, sender_nome: r.sender_nome, text: r.conteudo ?? r.text, created_at: r.created_at };
          setMsgs((m) => (m.some((x) => x.id === nm.id) ? m : [...m, nm]));
          if (r.sender_id !== user?.id) markRead(souMotorista);
        })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [bookingId, souMotorista, user?.id]);


  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length]);

  const [erro, setErro] = useState<string | null>(null);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || !user) return;
    const t = text.trim();
    setText("");
    setErro(null);
    const tempId = `tmp-${Date.now()}`;
    const optimistic: Msg = { id: tempId, sender_id: user.id, sender_nome: nome ?? user.email ?? "", text: t, created_at: new Date().toISOString() };
    setMsgs((m) => [...m, optimistic]);
    const { data, error } = await supabase.from("messages").insert({
      booking_id: bookingId, sender_id: user.id, sender_nome: nome ?? user.email, conteudo: t,
    }).select("id,sender_id,sender_nome,created_at,text:conteudo").single();
    if (error) {
      setErro(error.message);
      setMsgs((m) => m.filter((x) => x.id !== tempId));
      return;
    }
    setMsgs((m) => {
      const without = m.filter((x) => x.id !== tempId && x.id !== (data as Msg).id);
      return [...without, data as Msg];
    });
  }

  return (
    <div className="mx-auto flex h-screen max-w-md flex-col bg-background">
      <div className="bg-gradient-brand px-4 py-4 text-white shadow-glow">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate({ to: "/mensagens" })} className="rounded-full bg-white/20 p-2">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex-1">
            <p className="font-bold">{info?.outro ?? "Chat"}</p>
            <p className="text-[11px] text-white/85">{info?.rota} · {info?.status}</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {loading ? <div className="flex justify-center pt-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> :
        msgs.length === 0 ? <p className="text-center text-sm text-muted-foreground">Diga olá 👋</p> :
        <div className="space-y-2">
          {msgs.map((m) => {
            const meu = m.sender_id === user?.id;
            return (
              <div key={m.id} className={`flex ${meu ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${meu ? "bg-gradient-brand text-white" : "bg-card text-foreground shadow-card"}`}>
                  {m.text}
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>}
      </div>
      {erro && <p className="px-4 py-2 text-center text-xs text-destructive">{erro}</p>}

      <form onSubmit={send} className="flex items-center gap-2 border-t border-border bg-card p-3">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Mensagem"
          className="flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm outline-none focus:border-primary" />
        <button type="submit" className="rounded-full bg-gradient-brand p-2.5 text-white shadow-glow">
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

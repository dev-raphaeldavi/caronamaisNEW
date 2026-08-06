import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, Mail, Lock, User as UserIcon, Car } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "Entrar — Carona Mais" }] }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && session) navigate({ to: "/" });
  }, [session, loading]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErro(null);
    try {
      if (mode === "signup") {
        if (!nome.trim()) throw new Error("Informe seu nome");
        const { data, error } = await supabase.auth.signUp({ email, password: senha });
        if (error) throw error;
        if (data.user) {
          await supabase.from("profiles").upsert({ id: data.user.id, nome: nome.trim() });
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
        if (error) throw error;
      }
      navigate({ to: "/" });
    } catch (e: any) {
      setErro(e.message ?? "Erro");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-brand px-5 py-10 text-white">
      <div className="mx-auto max-w-md">
        <div className="flex flex-col items-center text-center">
          <div className="rounded-full bg-white/15 p-4 backdrop-blur"><Car className="h-8 w-8" /></div>
          <h1 className="mt-4 text-3xl font-bold">Carona Mais</h1>
          <p className="mt-1 text-sm text-white/80">Compartilhe trajetos. Economize. Conecte-se.</p>
        </div>

        <div className="mt-8 rounded-3xl bg-card p-6 text-foreground shadow-glow">
          <div className="mb-5 flex rounded-full bg-secondary p-1">
            {(["login","signup"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)}
                className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${
                  mode === m ? "bg-gradient-brand text-white shadow-glow" : "text-muted-foreground"
                }`}>
                {m === "login" ? "Entrar" : "Criar conta"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-3">
            {mode === "signup" && (
              <Field icon={<UserIcon className="h-4 w-4 text-primary" />}>
                <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Seu nome"
                  className="w-full bg-transparent text-sm outline-none" />
              </Field>
            )}
            <Field icon={<Mail className="h-4 w-4 text-primary" />}>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email"
                className="w-full bg-transparent text-sm outline-none" />
            </Field>
            <Field icon={<Lock className="h-4 w-4 text-primary" />}>
              <input type="password" required minLength={6} value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha (min 6)"
                className="w-full bg-transparent text-sm outline-none" />
            </Field>

            {erro && <p className="text-sm text-destructive">{erro}</p>}

            <button type="submit" disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand py-3.5 font-semibold text-white shadow-glow disabled:opacity-60">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : (mode === "login" ? "Entrar" : "Criar conta")}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function Field({ icon, children }: any) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-3 focus-within:border-primary">
      {icon}{children}
    </div>
  );
}

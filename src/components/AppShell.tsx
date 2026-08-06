import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Search, PlusCircle, Car, MessageCircle, User, Loader2, Shield } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { useUnread } from "@/lib/useUnread";
import { useIsAdmin } from "@/lib/useIsAdmin";


const tabs = [
  { to: "/", label: "Procurar", icon: Search },
  { to: "/oferecer", label: "Oferecer", icon: PlusCircle },
  { to: "/viagens", label: "Viagens", icon: Car },
  { to: "/mensagens", label: "Mensagens", icon: MessageCircle },
  { to: "/perfil", label: "Perfil", icon: User },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const { total } = useUnread();
  const { isAdmin } = useIsAdmin();


  useEffect(() => {
    if (!loading && !session && pathname !== "/auth") navigate({ to: "/auth" });
  }, [loading, session, pathname]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-background pb-20">
      <main className="flex-1">{children}</main>
      <nav className="fixed bottom-0 left-1/2 z-50 w-full max-w-md -translate-x-1/2 border-t border-border bg-card/95 backdrop-blur">
        <ul className={`grid ${isAdmin ? "grid-cols-6" : "grid-cols-5"}`}>
          {tabs.map(({ to, label, icon: Icon }) => {
            const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
            const badge = to === "/mensagens" && total > 0 ? total : 0;
            return (
              <li key={to}>
                <Link to={to}
                  className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
                    active ? "text-primary" : "text-muted-foreground"
                  }`}>
                  <span className="relative">
                    <Icon className={`h-5 w-5 ${active ? "stroke-[2.5]" : ""}`} />
                    {badge > 0 && (
                      <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-white">
                        {badge > 99 ? "99+" : badge}
                      </span>
                    )}
                  </span>
                  {label}
                </Link>
              </li>
            );
          })}
          {isAdmin && (
            <li>
              <Link to="/admin"
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
                  pathname.startsWith("/admin") ? "text-primary" : "text-muted-foreground"
                }`}>
                <Shield className={`h-5 w-5 ${pathname.startsWith("/admin") ? "stroke-[2.5]" : ""}`} />
                Admin
              </Link>
            </li>
          )}
        </ul>
      </nav>
    </div>
  );
}

export function GradientHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="bg-gradient-brand px-5 pb-8 pt-10 text-white shadow-glow">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-white/85">{subtitle}</p>}
      {children}
    </div>
  );
}

import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { useAuth } from "./auth";

export function useIsAdmin() {
  const { user, loading: authLoading } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (authLoading) { setLoading(true); return; }
    if (!user) { setIsAdmin(false); setLoading(false); return; }
    setLoading(true);
    (async () => {
      try {
        const { data, error } = await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" });
        if (!active) return;
        setIsAdmin(!error && !!data);
      } catch { if (active) setIsAdmin(false); }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [authLoading, user?.id]);

  return { isAdmin, loading };
}

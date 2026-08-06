import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";

export type UnreadMap = Record<string, number>;

export function useUnread() {
  const { user } = useAuth();
  const [counts, setCounts] = useState<UnreadMap>({});
  const [total, setTotal] = useState(0);
  const instanceId = useRef(Math.random().toString(36).slice(2));

  const refresh = useCallback(async () => {
    if (!user) return;
    const { data: bks } = await supabase
      .from("bookings")
      .select("id,passenger_id,last_read_driver,last_read_passenger,ride:rides(driver_id)");
    if (!bks) return;
    const map: UnreadMap = {};
    for (const b of bks as any[]) {
      const isDriver = b.ride?.driver_id === user.id;
      const isPass = b.passenger_id === user.id;
      if (!isDriver && !isPass) continue;
      const lastRead = isDriver ? b.last_read_driver : b.last_read_passenger;
      const { count } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", b.id)
        .neq("sender_id", user.id)
        .gt("created_at", lastRead ?? "1970-01-01");
      if (count && count > 0) map[b.id] = count;
    }
    setCounts(map);
    setTotal(Object.values(map).reduce((a, b) => a + b, 0));
  }, [user?.id]);

  useEffect(() => {
    if (!user) {
      setCounts({});
      setTotal(0);
      return;
    }

    refresh();
    const ch = supabase
      .channel(`unread-${user.id}-${instanceId.current}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => refresh())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "bookings" }, () => refresh())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id, refresh]);

  return { counts, total, refresh };
}

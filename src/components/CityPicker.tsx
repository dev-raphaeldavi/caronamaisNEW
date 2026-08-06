import { useEffect, useState } from "react";
import { MapPin, ArrowRight, Loader2 } from "lucide-react";
import { searchCities, type Place } from "@/lib/geo";

export function CityPicker({
  placeholder,
  value,
  onPick,
}: {
  placeholder: string;
  value: Place | null;
  onPick: (p: Place | null) => void;
}) {
  const [q, setQ] = useState(value?.nome ?? "");
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2 || (value && q === value.nome)) {
      setResults([]);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchCities(q);
      setResults(r);
      setLoading(false);
    }, 220);
    return () => clearTimeout(t);
  }, [q, value]);

  return (
    <div className="relative">
      <div className="relative">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            if (value) onPick(null);
          }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-border bg-card px-4 py-3 pr-10 text-sm outline-none focus:border-primary"
        />
        {loading && <Loader2 className="absolute right-3 top-3.5 h-4 w-4 animate-spin text-primary" />}
      </div>
      {open && results.length > 0 && (
        <ul className="absolute z-20 mt-2 max-h-72 w-full overflow-auto divide-y divide-border rounded-2xl border border-border bg-card shadow-card">
          {results.map((o) => (
            <li key={`${o.lat}-${o.lon}`}>
              <button
                onClick={() => {
                  onPick(o);
                  setQ(o.nome);
                  setResults([]);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-muted"
              >
                <MapPin className="h-4 w-4 text-primary" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">{o.nome}</p>
                  <p className="truncate text-xs text-muted-foreground">{o.sub}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

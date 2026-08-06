import { useState } from "react";
import { format, addDays, isSameDay, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarIcon, X } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type Props = {
  value: string; // YYYY-MM-DD or ""
  onChange: (v: string) => void;
};

const toIso = (d: Date) => format(d, "yyyy-MM-dd");

export function DateChipPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const selected = value ? parseISO(value) : undefined;
  const hoje = new Date();
  const amanha = addDays(hoje, 1);

  // próximo sábado
  const sab = addDays(hoje, (6 - hoje.getDay() + 7) % 7 || 7);

  const chips = [
    { label: "Qualquer dia", active: !value, onClick: () => onChange("") },
    { label: "Hoje", active: !!selected && isSameDay(selected, hoje), onClick: () => onChange(toIso(hoje)) },
    { label: "Amanhã", active: !!selected && isSameDay(selected, amanha), onClick: () => onChange(toIso(amanha)) },
    { label: "Sábado", active: !!selected && isSameDay(selected, sab), onClick: () => onChange(toIso(sab)) },
  ];

  const rotulo = selected
    ? format(selected, "EEE, d 'de' MMM", { locale: ptBR })
    : "Escolher data";

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "group flex w-full items-center justify-between gap-3 rounded-xl border bg-gradient-to-br from-card to-secondary/40 px-3.5 py-2.5 text-left text-sm font-medium transition-all hover:shadow-glow",
              selected ? "border-primary text-foreground" : "border-border text-muted-foreground",
            )}
          >
            <span className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-brand text-white shadow-glow">
                <CalendarIcon className="h-4 w-4" />
              </span>
              <span className="capitalize">{rotulo}</span>
            </span>
            {selected && (
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => { e.stopPropagation(); onChange(""); }}
                className="rounded-full p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0 pointer-events-auto">
          <Calendar
            mode="single"
            locale={ptBR}
            selected={selected}
            onSelect={(d) => { if (d) { onChange(toIso(d)); setOpen(false); } }}
            disabled={(d) => d < new Date(new Date().setHours(0,0,0,0))}
            initialFocus
            className="p-3 pointer-events-auto"
          />
        </PopoverContent>
      </Popover>

      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={c.onClick}
            className={cn(
              "rounded-full border px-3 py-1 text-[11px] font-semibold transition-all",
              c.active
                ? "border-transparent bg-gradient-brand text-white shadow-glow"
                : "border-border bg-card text-muted-foreground hover:border-primary hover:text-primary",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

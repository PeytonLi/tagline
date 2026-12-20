// Deterministic pricing. The LLM extracts quantities; this file does all the money math.
// Everything is computed in integer cents to avoid float drift.

export type Kind = "labor" | "material" | "equipment";

export type RateItem = {
  kind: Kind;
  code: string;
  label: string;
  unit: string;
  rate_st: number;
  rate_ot: number | null;
};

export type Line = {
  id: string;
  kind: Kind;
  code: string | null; // rate sheet code, null if the item is not on the contract rate sheet
  description: string;
  qty: number; // labor: number of workers; material: units; equipment: hours
  hours_st: number; // labor only
  hours_ot: number; // labor only
  unit: string;
  source_quote: string; // the foreman's words this line came from
  flag?: string | null;
};

export type PricedLine = Line & {
  rate_st: number | null;
  rate_ot: number | null;
  total_cents: number | null; // null = cannot price, office must fix
};

export type Totals = {
  labor_cents: number;
  material_cents: number;
  equipment_cents: number;
  markup_cents: number;
  overhead_profit_cents: number;
  total_cents: number;
  unpriced: number;
};

const cents = (dollars: number) => Math.round(dollars * 100);

export function priceLine(line: Line, rates: RateItem[]): PricedLine {
  const rate = line.code ? rates.find((r) => r.code === line.code && r.kind === line.kind) : undefined;
  if (!rate) {
    return { ...line, rate_st: null, rate_ot: null, total_cents: null, flag: line.flag ?? "Not on contract rate sheet: price manually" };
  }
  let total: number;
  if (line.kind === "labor") {
    const ot = rate.rate_ot ?? rate.rate_st * 1.5;
    total = line.qty * (line.hours_st * cents(rate.rate_st) + line.hours_ot * cents(ot));
    return { ...line, rate_st: rate.rate_st, rate_ot: ot, total_cents: Math.round(total) };
  }
  total = line.qty * cents(rate.rate_st);
  return { ...line, rate_st: rate.rate_st, rate_ot: null, total_cents: Math.round(total) };
}

export function priceTicket(
  lines: Line[],
  rates: RateItem[],
  company: { material_markup_pct: number; overhead_profit_pct: number },
): { lines: PricedLine[]; totals: Totals } {
  const priced = lines.map((l) => priceLine(l, rates));
  const sum = (k: Kind) => priced.filter((l) => l.kind === k).reduce((s, l) => s + (l.total_cents ?? 0), 0);
  const labor = sum("labor");
  const material = sum("material");
  const equipment = sum("equipment");
  const markup = Math.round((material * Number(company.material_markup_pct)) / 100);
  const subtotal = labor + material + markup + equipment;
  const op = Math.round((subtotal * Number(company.overhead_profit_pct)) / 100);
  return {
    lines: priced,
    totals: {
      labor_cents: labor,
      material_cents: material,
      equipment_cents: equipment,
      markup_cents: markup,
      overhead_profit_cents: op,
      total_cents: subtotal + op,
      unpriced: priced.filter((l) => l.total_cents === null).length,
    },
  };
}

/** Plain-language line: "2 × Journeyman · 4 hrs" or "40 ft · 3/4" EMT conduit". */
export function plainLine(l: Pick<Line, "kind" | "qty" | "hours_st" | "hours_ot" | "unit" | "description">) {
  const hr = (n: number) => `${n} hr${n === 1 ? "" : "s"}`;
  if (l.kind === "labor") return `${l.qty > 1 ? `${l.qty} × ` : ""}${l.description} · ${hr(l.hours_st + l.hours_ot)}${l.hours_ot ? ` (${l.hours_ot} OT)` : ""}`;
  if (l.kind === "equipment") return `${l.description} · ${hr(l.qty)}`;
  return `${l.qty} ${l.unit} · ${l.description}`;
}

/** Unit rate for display: $112, $1.85, $6.80. */
export const rate = (n: number | null) => (n === null ? "—" : `$${Number.isInteger(n) ? n : n.toFixed(2)}`);

export const usd = (c: number | null) =>
  c === null ? "—" : (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

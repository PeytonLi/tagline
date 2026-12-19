import { expect, test } from "vitest";
import { priceTicket, type Line, type RateItem } from "./pricing";

const rates: RateItem[] = [
  { kind: "labor", code: "JOURNEYMAN", label: "Journeyman", unit: "hr", rate_st: 98, rate_ot: 147 },
  { kind: "labor", code: "APPRENTICE", label: "Apprentice", unit: "hr", rate_st: 68, rate_ot: null },
  { kind: "material", code: "EMT-075", label: '3/4" EMT', unit: "ft", rate_st: 1.85, rate_ot: null },
  { kind: "equipment", code: "LIFT-SCISSOR", label: "Scissor lift", unit: "hr", rate_st: 45, rate_ot: null },
];
const base = { id: "x", description: "", unit: "", source_quote: "", hours_st: 0, hours_ot: 0 };

test("prices labor, materials, equipment with markup and O&P", () => {
  const lines: Line[] = [
    { ...base, kind: "labor", code: "JOURNEYMAN", qty: 1, hours_st: 3.5, hours_ot: 1 }, // 343 + 147 = 490
    { ...base, kind: "labor", code: "APPRENTICE", qty: 2, hours_st: 2, hours_ot: 0.5 }, // 2*(136 + 51) = 374 (OT defaults to 1.5x)
    { ...base, kind: "material", code: "EMT-075", qty: 40 }, // 74
    { ...base, kind: "equipment", code: "LIFT-SCISSOR", qty: 2 }, // 90
  ];
  const { totals, lines: priced } = priceTicket(lines, rates, { material_markup_pct: 15, overhead_profit_pct: 10 });
  expect(priced.map((l) => l.total_cents)).toEqual([49000, 37400, 7400, 9000]);
  expect(totals.markup_cents).toBe(1110); // 15% of 74.00
  expect(totals.overhead_profit_cents).toBe(10391); // 10% of 1039.10
  expect(totals.total_cents).toBe(114301);
  expect(totals.unpriced).toBe(0);
});

test("unknown codes are flagged, never invented", () => {
  const { lines, totals } = priceTicket(
    [{ ...base, kind: "material", code: null, description: "fire caulk", qty: 2 }],
    rates,
    { material_markup_pct: 15, overhead_profit_pct: 10 },
  );
  expect(lines[0].total_cents).toBeNull();
  expect(lines[0].flag).toMatch(/rate sheet/);
  expect(totals.unpriced).toBe(1);
  expect(totals.total_cents).toBe(0);
});

// Pure helpers for recipe review: sanity checks, ingredient-name unification, % conversion, batch cost.
type Ing = { name: string; amount: number; unit: string; percentage?: number; cost?: number };
type Step = { description: string; ingredient_ref?: string; temperature?: string };
export type Issue = { level: "error" | "warn" | "info"; text: string };

export const norm = (s: string) =>
  (s || "").toLowerCase().replace(/[ً-ٟـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/[()\-_/،,.]/g, " ").replace(/\s+/g, " ").trim();
const core = (s: string) => norm(s).split(" ").map((w) => w.replace(/^ال/, "")).filter(Boolean).join(" ");

const W: Record<string, number> = { كجم: 1000, كغم: 1000, كيلو: 1000, kg: 1000, جم: 1, جرام: 1, غرام: 1, g: 1, طن: 1e6 };
const V: Record<string, number> = { لتر: 1000, l: 1000, ليتر: 1000, مل: 1, ml: 1 };
export function unitKind(u: string): { kind: "w" | "v" | "pct"; k: number } | null {
  const x = norm(u).replace(/\.$/, "");
  if (x in W) return { kind: "w", k: W[x] };
  if (x in V) return { kind: "v", k: V[x] };
  if (x === "%" || x === "نسبه") return { kind: "pct", k: 1 };
  return null;
}

function dice(a: string, b: string) {
  const g = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) { const t = s.slice(i, i + 2); m.set(t, (m.get(t) ?? 0) + 1); } return m; };
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const A = g(a), B = g(b); let n = 0;
  A.forEach((c, t) => { n += Math.min(c, B.get(t) ?? 0); });
  return (2 * n) / (a.length + b.length - 2);
}

/** For each ingredient whose name is not already a known name, the closest known name (if clearly the same material). */
export function suggestNames(ings: Ing[], known: string[]): Array<{ index: number; from: string; to: string }> {
  const kn = Array.from(new Set(known.map((k) => k.trim()).filter(Boolean)));
  const exact = new Set(kn.map(norm));
  const out: Array<{ index: number; from: string; to: string }> = [];
  ings.forEach((i, index) => {
    const n = i.name.trim(); if (!n || exact.has(norm(n))) return;
    const c = core(n);
    let best: { name: string; s: number } | null = null;
    for (const k of kn) {
      const ck = core(k);
      const s = c === ck ? 1 : (c.length > 2 && ck.length > 2 && (c.includes(ck) || ck.includes(c)) && Math.abs(c.length - ck.length) <= 6) ? 0.9 : dice(c, ck);
      if (s >= 0.82 && (!best || s > best.s)) best = { name: k, s };
    }
    if (best) out.push({ index, from: n, to: best.name });
  });
  return out;
}

export function checkRecipe(ings: Ing[], steps: Step[], baseQty: number, baseUnit: string): Issue[] {
  const out: Issue[] = [];
  const list = ings.filter((i) => i.name.trim());
  if (!list.length) return [{ level: "error", text: "لا توجد خامات في الوصفة." }];
  const seen = new Map<string, number>();
  list.forEach((i) => seen.set(core(i.name), (seen.get(core(i.name)) ?? 0) + 1));
  seen.forEach((n, k) => { if (n > 1) out.push({ level: "warn", text: `الخامة «${list.find((i) => core(i.name) === k)!.name}» مكررة ${n} مرات.` }); });
  list.forEach((i) => {
    if (!(i.amount > 0) && i.percentage == null) out.push({ level: "warn", text: `الخامة «${i.name}» بدون كمية أو نسبة.` });
    if (i.amount < 0 || (i.percentage ?? 0) < 0) out.push({ level: "error", text: `قيمة سالبة في الخامة «${i.name}».` });
    if ((i.percentage ?? 0) > 100) out.push({ level: "error", text: `نسبة «${i.name}» أكبر من 100%.` });
    if (i.amount > 0 && i.unit && !unitKind(i.unit)) out.push({ level: "info", text: `وحدة غير معتادة «${i.unit}» في الخامة «${i.name}».` });
  });
  const withPct = list.filter((i) => i.percentage != null);
  if (withPct.length && withPct.length === list.length) {
    const sum = withPct.reduce((n, i) => n + (i.percentage ?? 0), 0);
    if (Math.abs(sum - 100) > 1) out.push({ level: sum > 100 ? "error" : "warn", text: `مجموع النسب ${+sum.toFixed(2)}% وليس 100%.` });
  }
  const bk = unitKind(baseUnit);
  if (bk && bk.kind !== "pct" && baseQty > 0) {
    const same = list.filter((i) => i.amount > 0 && unitKind(i.unit)?.kind === bk.kind);
    if (same.length && same.length === list.filter((i) => i.amount > 0).length) {
      const total = same.reduce((n, i) => n + i.amount * unitKind(i.unit)!.k, 0) / bk.k;
      if (Math.abs(total - baseQty) / baseQty > 0.02) out.push({ level: "warn", text: `مجموع الخامات ${+total.toFixed(3)} ${baseUnit} بينما كمية الأساس ${baseQty} ${baseUnit}.` });
    }
  }
  steps.forEach((s, n) => {
    if (s.ingredient_ref && !list.some((i) => core(i.name) === core(s.ingredient_ref!) || core(i.name).includes(core(s.ingredient_ref!)) || core(s.ingredient_ref!).includes(core(i.name))))
      out.push({ level: "warn", text: `الخطوة ${n + 1} تذكر خامة «${s.ingredient_ref}» غير موجودة في قائمة الخامات.` });
    const t = parseFloat((s.temperature || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
    if (!Number.isNaN(t) && (t > 200 || t < -40)) out.push({ level: "warn", text: `درجة حرارة غير منطقية في الخطوة ${n + 1} (${s.temperature}).` });
  });
  return out;
}

/** Amounts -> % of the base batch (same unit family only). Returns the new list and how many rows could not be converted. */
export function toPercentages<T extends Ing>(ings: T[], baseQty: number, baseUnit: string): { list: T[]; skipped: number } {
  const bk = unitKind(baseUnit);
  let skipped = 0;
  if (!bk || bk.kind === "pct" || !(baseQty > 0)) return { list: ings, skipped: ings.filter((i) => i.name.trim() && i.amount > 0).length };
  const list = ings.map((i) => {
    const k = unitKind(i.unit);
    if (!i.name.trim() || !(i.amount > 0)) return i;
    if (!k || k.kind !== bk.kind) { skipped++; return i; }
    return { ...i, percentage: +(((i.amount * k.k) / (baseQty * bk.k)) * 100).toFixed(3) };
  });
  return { list, skipped };
}

/** Sum of amount x cost (cost is per the ingredient's own unit). */
export function batchCost(ings: Ing[]): { total: number; priced: number; all: number } {
  const rows = ings.filter((i) => i.name.trim() && i.amount > 0);
  const priced = rows.filter((i) => i.cost != null && i.cost > 0);
  return { total: +priced.reduce((n, i) => n + i.amount * (i.cost as number), 0).toFixed(2), priced: priced.length, all: rows.length };
}

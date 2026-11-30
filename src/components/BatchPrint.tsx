import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Printer, FileDown, X, Search } from "lucide-react";
import { PrintReport } from "@/components/PrintReport";
import { norm } from "@/lib/recipe-checks";

type Ing = { name: string; amount: number; unit: string; code?: string; supplier?: string; percentage?: number };
type Step = { order: number; description: string; ingredient_ref?: string; quantity?: string; stir_speed?: string; stir_time?: string; temperature?: string; pressure?: string };
export type BatchProduct = {
  id: string; name: string; code: string | null; product_type: string | null; package_size: string | null;
  base_quantity: number; base_unit: string; ingredients: Ing[]; spec: Record<string, any>; recipe: { steps: Step[] }; notes: string | null;
};
export type BatchConfig = {
  items: Array<{ product: BatchProduct; qty: number }>;
  sections: { ingredients: boolean; spec: boolean; steps: boolean; notes: boolean; totals: boolean };
  pageBreak: boolean;
};

export const SPEC_LABELS: Record<string, string> = {
  ph: "pH", brix: "Brix", viscosity: "اللزوجة", net_weight: "الوزن الصافي", shelf_life: "مدة الصلاحية", storage: "التخزين", allergens: "مسببات الحساسية",
};
const fmt = (n: number) => (Number.isFinite(n) ? +n.toFixed(3) : 0).toLocaleString("ar-EG", { maximumFractionDigits: 3 });

export function BatchPrintDialog({ products, onClose, onRun }: {
  products: BatchProduct[]; onClose: () => void; onRun: (cfg: BatchConfig, mode: "print" | "pdf") => void;
}) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Record<string, number>>({});
  const [sections, setSections] = useState<BatchConfig["sections"]>({ ingredients: true, spec: true, steps: true, notes: false, totals: true });
  const [pageBreak, setPageBreak] = useState(false);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return products.filter((p) => !s || p.name.toLowerCase().includes(s) || (p.code ?? "").toLowerCase().includes(s));
  }, [products, q]);
  const chosen = products.filter((p) => sel[p.id] != null);
  const toggle = (p: BatchProduct) => setSel((m) => { const n = { ...m }; if (n[p.id] != null) delete n[p.id]; else n[p.id] = p.base_quantity || 1; return n; });
  const allOn = list.length > 0 && list.every((p) => sel[p.id] != null);
  const run = (mode: "print" | "pdf") => onRun({ items: chosen.map((p) => ({ product: p, qty: sel[p.id] })), sections, pageBreak }, mode);
  const tog = (k: keyof BatchConfig["sections"], label: string) => (
    <label key={k} className="flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-sm">
      <input type="checkbox" checked={sections[k]} onChange={(e) => setSections((s) => ({ ...s, [k]: e.target.checked }))} />{label}
    </label>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" dir="rtl">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-indigo-600 to-sky-600 px-5 py-3 text-white">
          <h3 className="flex items-center gap-2 font-bold"><Printer className="size-4" /> طباعة عدة منتجات معًا</h3>
          <button onClick={onClose} className="rounded-md p-1 hover:bg-white/20" aria-label="إغلاق"><X className="size-5" /></button>
        </div>
        <div className="space-y-4 overflow-y-auto p-5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن منتج…" className="pr-9" />
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setSel((m) => {
              const n = { ...m };
              list.forEach((p) => { if (allOn) delete n[p.id]; else if (n[p.id] == null) n[p.id] = p.base_quantity || 1; });
              return n;
            })}>{allOn ? "إلغاء الكل" : "تحديد الكل"}</Button>
          </div>
          <div className="max-h-72 space-y-1.5 overflow-y-auto">
            {list.length === 0 && <div className="py-6 text-center text-sm text-slate-500">لا توجد منتجات.</div>}
            {list.map((p) => {
              const on = sel[p.id] != null;
              return (
                <div key={p.id} className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${on ? "border-indigo-300 bg-indigo-50/60" : "bg-white"}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(p)} className="size-4" aria-label={p.name} />
                  <button type="button" onClick={() => toggle(p)} className="min-w-0 flex-1 text-right">
                    <div className="truncate font-semibold" dir="auto">{p.name}</div>
                    <div className="truncate text-xs text-slate-500">{[p.code, p.product_type, p.package_size].filter(Boolean).join(" · ") || "—"}</div>
                  </button>
                  {on && (
                    <label className="flex items-center gap-1 text-xs text-slate-600">
                      الكمية
                      <input type="number" min={0} step="any" value={sel[p.id]} onChange={(e) => setSel((m) => ({ ...m, [p.id]: Number(e.target.value) }))}
                        className="w-24 rounded-md border px-2 py-1 text-sm" />
                      {p.base_unit}
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          <div>
            <div className="mb-1.5 text-sm font-semibold">محتوى الطباعة</div>
            <div className="flex flex-wrap gap-2">
              {tog("ingredients", "الخامات")}{tog("spec", "المواصفات")}{tog("steps", "خطوات التصنيع")}{tog("notes", "الملاحظات")}{tog("totals", "جدول إجمالي الخامات المجمّع")}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-sm font-semibold">ترتيب المنتجات في الورق</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm ${!pageBreak ? "border-indigo-300 bg-indigo-50/60" : ""}`}>
                <input type="radio" checked={!pageBreak} onChange={() => setPageBreak(false)} className="mt-1" />
                <span><b>متتالية</b><br /><span className="text-xs text-slate-500">منتجات أكثر في نفس الصفحة، توفيرًا للورق</span></span>
              </label>
              <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm ${pageBreak ? "border-indigo-300 bg-indigo-50/60" : ""}`}>
                <input type="radio" checked={pageBreak} onChange={() => setPageBreak(true)} className="mt-1" />
                <span><b>كل منتج في صفحة</b><br /><span className="text-xs text-slate-500">بداية صفحة جديدة لكل منتج</span></span>
              </label>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t bg-slate-50 px-5 py-3">
          <span className="ml-auto text-sm text-slate-600">{chosen.length ? `تم اختيار ${chosen.length}` : "اختر منتجًا واحدًا على الأقل"}</span>
          <Button disabled={!chosen.length} onClick={() => run("print")}><Printer className="size-4" /> طباعة</Button>
          <Button variant="outline" disabled={!chosen.length} onClick={() => run("pdf")}><FileDown className="size-4" /> حفظ PDF</Button>
        </div>
      </div>
    </div>
  );
}

/** The combined print layout (mounted only while printing). */
export function BatchPrintReport({ cfg, department }: { cfg: BatchConfig; department: string }) {
  const { items, sections, pageBreak } = cfg;
  const totals = useMemo(() => {
    const m = new Map<string, { name: string; unit: string; total: number; from: number }>();
    for (const { product, qty } of items) {
      const f = product.base_quantity > 0 ? qty / product.base_quantity : 0;
      for (const i of product.ingredients) {
        if (!i.name.trim()) continue;
        const k = `${norm(i.name)}|${norm(i.unit)}`;
        const cur = m.get(k) ?? { name: i.name, unit: i.unit, total: 0, from: 0 };
        cur.total += i.amount * f; cur.from++;
        m.set(k, cur);
      }
    }
    return Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name, "ar"));
  }, [items]);

  return (
    <PrintReport
      title="تقرير المنتجات وحساب الخامات"
      department={department}
      reportNumber={items.map((x) => x.product.code).filter(Boolean).join(" / ") || undefined}
      product={items.map((x) => x.product.name).join(" + ")}
      meta={[{ label: "عدد المنتجات", value: String(items.length) }]}
    >
      {items.map(({ product, qty }, idx) => {
        const f = product.base_quantity > 0 ? qty / product.base_quantity : 0;
        const steps = [...product.recipe.steps].sort((a, b) => a.order - b.order);
        const spec = Object.entries(product.spec).filter(([, v]) => v);
        return (
          <section key={product.id} className={`print-product ${pageBreak && idx > 0 ? "print-section" : ""}`}>
            <div className="print-product-head">
              <strong dir="auto">{idx + 1}. {product.name}</strong>
              <span>{[product.code && `الكود: ${product.code}`, product.product_type, product.package_size, `الكمية المستهدفة: ${fmt(qty)} ${product.base_unit}`].filter(Boolean).join(" · ")}</span>
            </div>
            {sections.ingredients && product.ingredients.length > 0 && (
              <table><thead><tr><th>#</th><th>الخامة</th><th>الكود</th><th>المورد</th><th>الكمية</th><th>الوحدة</th><th>%</th></tr></thead>
                <tbody>{product.ingredients.map((i, n) => (
                  <tr key={n}><td>{n + 1}</td><td>{i.name}</td><td>{i.code || "—"}</td><td>{i.supplier || "—"}</td><td>{fmt(i.amount * f)}</td><td>{i.unit}</td><td>{i.percentage != null ? `${i.percentage}%` : "—"}</td></tr>
                ))}</tbody></table>
            )}
            {sections.spec && spec.length > 0 && (
              <table><tbody>{spec.map(([k, v]) => <tr key={k}><th>{SPEC_LABELS[k] ?? k}</th><td>{String(v)}</td></tr>)}</tbody></table>
            )}
            {sections.steps && steps.length > 0 && (
              <ol>{steps.map((s, n) => {
                const extra = [s.ingredient_ref && `الخامة: ${s.ingredient_ref}`, s.quantity && `الكمية: ${s.quantity}`, s.stir_speed && `السرعة: ${s.stir_speed}`, s.stir_time && `المدة: ${s.stir_time}`, s.temperature && `الحرارة: ${s.temperature}`, s.pressure && `الضغط: ${s.pressure}`].filter(Boolean);
                return <li key={n}><strong>{s.description}</strong>{extra.length > 0 && <div>{extra.join(" · ")}</div>}</li>;
              })}</ol>
            )}
            {sections.notes && product.notes && <p>{product.notes}</p>}
          </section>
        );
      })}
      {sections.totals && items.length > 1 && totals.length > 0 && (
        <section className="print-product">
          <div className="print-product-head"><strong>إجمالي الخامات المطلوبة لكل المنتجات</strong><span>الخامة المتكررة تُجمع كميتها (بنفس الوحدة)</span></div>
          <table><thead><tr><th>#</th><th>الخامة</th><th>الإجمالي</th><th>الوحدة</th><th>عدد المنتجات</th></tr></thead>
            <tbody>{totals.map((t, n) => <tr key={n}><td>{n + 1}</td><td>{t.name}</td><td>{fmt(t.total)}</td><td>{t.unit}</td><td>{t.from}</td></tr>)}</tbody></table>
        </section>
      )}
    </PrintReport>
  );
}

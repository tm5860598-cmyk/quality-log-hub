import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { X, Upload, Camera, Sparkles, AlertTriangle, Loader2, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { snapshotProduct, uploadSources } from "@/lib/product-history";

type Ex = { id: string; name: string; code: string | null; ingredients: any[]; recipe: { steps: any[]; parameters: any }; spec: any };
export type ImportFields = {
  name: string; code: string | null; product_type: string | null; package_size: string | null;
  base_quantity: number; base_unit: string; ingredients: any[]; recipe: { steps: any[]; parameters: any }; spec: any;
};
type Result = any;

const IMG_RE = /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i;
const clean = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && String(v).trim() !== ""));
const norm = (s: string) => s.toLowerCase().replace(/[ً-ٟـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();

/** Downscale a photo so the request stays small (phones take 5–10MB pictures). */
async function toDataUrl(file: File, max = 1800): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c.toDataURL("image/jpeg", 0.85);
}

function build(r: Result, existing: Ex | null, mode: "replace" | "merge"): ImportFields {
  const ings = (r.ingredients ?? []).filter((i: any) => i?.name?.trim()).map((i: any) => ({
    name: i.name.trim(), amount: Number(i.amount) || 0, unit: (i.unit || "").trim() || "كجم",
    ...(i.percentage != null ? { percentage: Number(i.percentage) } : {}),
    ...(i.supplier ? { supplier: i.supplier } : {}), ...(i.code ? { code: i.code } : {}),
  }));
  const steps = (r.steps ?? []).filter((s: any) => s?.description?.trim()).map((s: any) => clean({
    description: s.description.trim(), ingredient_ref: s.ingredientRef, quantity: s.quantity, stir_speed: s.stirSpeed,
    stir_time: s.stirTime, temperature: s.temperature, pressure: s.pressure, notes: s.notes,
  }));
  const p = r.parameters ?? {};
  const params = clean({ pasteurization_time: p.pasteurizationTime, cooling_time: p.coolingTime, filling_point: p.fillingPoint, special_instructions: p.specialInstructions });
  const sp = r.spec ?? {};
  const spec = clean({ ph: sp.ph, brix: sp.brix, viscosity: sp.viscosity, net_weight: sp.netWeight, shelf_life: sp.shelfLife, storage: sp.storage, allergens: sp.allergens });
  const base = {
    name: r.productName?.trim() || existing?.name || "", code: r.code?.trim() || existing?.code || null,
    product_type: r.productType?.trim() || null, package_size: r.packageSize?.trim() || null,
    base_quantity: Number(r.baseQuantity) > 0 ? Number(r.baseQuantity) : 1, base_unit: (r.baseUnit || "").trim() || "كجم",
  };
  if (existing && mode === "merge") {
    const have = new Set(existing.ingredients.map((i: any) => norm(i.name)));
    const addIngs = ings.filter((i: any) => !have.has(norm(i.name)));
    const addSteps = steps.filter((s: any) => !existing.recipe.steps.some((x: any) => norm(x.description) === norm(s.description)));
    return {
      ...base, name: existing.name, code: existing.code,
      ingredients: [...existing.ingredients, ...addIngs],
      recipe: { steps: [...existing.recipe.steps, ...addSteps].map((s: any, i: number) => ({ ...s, order: i + 1 })), parameters: { ...params, ...existing.recipe.parameters } },
      spec: { ...spec, ...existing.spec },
    };
  }
  return {
    ...base, ingredients: ings,
    recipe: { steps: steps.map((s: any, i: number) => ({ ...s, order: i + 1 })), parameters: params },
    spec: existing ? { ...existing.spec, ...spec } : spec,
  };
}

export function RecipeImportDialog({ products, category, userId, onClose, onApply, onBatchSaved }: {
  products: Ex[]; category: string; userId: string; onClose: () => void;
  onApply: (existing: Ex | null, fields: ImportFields, files: File[]) => void; onBatchSaved: () => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [all, setAll] = useState<Result[] | null>(null);
  const [picked, setPicked] = useState<Record<number, { on: boolean; target: string }>>({});
  const [saving, setSaving] = useState(false);
  const res: Result | null = all && all.length === 1 ? all[0] : null;
  const setRes = (v: null) => { void v; setAll(null); };
  const [target, setTarget] = useState<string>("new");
  const [mode, setMode] = useState<"replace" | "merge">("replace");
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  const add = (list: FileList | File[] | null) => { if (list) setFiles((a) => [...a, ...Array.from(list)].slice(0, 6)); };
  const existing = target === "new" ? null : products.find((p) => p.id === target) ?? null;

  async function analyze() {
    if (!files.length) return toast.error("اختر صورة أو ملف الوصفة أولًا");
    setBusy(true); setAll(null);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("سجّل الدخول أولًا");
      const images: string[] = []; let text = "";
      for (const f of files) {
        if (f.type.startsWith("image/") || IMG_RE.test(f.name)) { setMsg("تجهيز الصورة…"); images.push(await toDataUrl(f)); }
        else {
          const { extractPagesLocal } = await import("@/lib/doc-client-extract");
          const pages = await extractPagesLocal(f, (p, l) => setMsg(`${l} ${Math.round(p)}%`));
          text += `\n\n--- ${f.name} ---\n${pages.map((x) => x.text).join("\n")}`;
        }
      }
      setMsg("فهم الوصفة…");
      const r = await fetch("/api/recipe-import", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text, images, hint, products: products.map((p) => ({ id: p.id, name: p.name, code: p.code })) }),
      });
      if (!r.ok) {
        const detail = (await r.text().catch(() => "")).slice(0, 220);
        throw new Error(r.status === 422 ? "لم أجد وصفة واضحة في هذا الملف" : r.status === 401 ? "انتهت الجلسة، سجّل الدخول من جديد" : `تعذّر تحليل الوصفة (${r.status})${detail ? `: ${detail}` : ""}`);
      }
      const j = await r.json() as { recipes: Result[] };
      setAll(j.recipes);
      const m = (x: Result) => (x.matchProductId && products.some((p) => p.id === x.matchProductId) ? x.matchProductId : "new");
      setTarget(m(j.recipes[0]));
      setPicked(Object.fromEntries(j.recipes.map((x, i) => [i, { on: true, target: m(x) }])));
    } catch (e: any) { toast.error(e?.message || "حدث خطأ"); }
    finally { setBusy(false); setMsg(""); }
  }

  const preview = res ? build(res, existing, mode) : null;

  async function saveBatch() {
    if (!all) return;
    const rows = all.map((r, i) => ({ r, i, ...picked[i] })).filter((x) => x.on);
    if (!rows.length) return toast.error("اختر وصفة واحدة على الأقل");
    setSaving(true);
    let ok = 0, fail = 0;
    const sources = await uploadSources(files, userId);
    for (const x of rows) {
      const ex = x.target === "new" ? null : products.find((p) => p.id === x.target) ?? null;
      const f = build(x.r, ex, mode);
      const recipe = { ...f.recipe, ...(sources.length || (ex as any)?.recipe?.sources?.length ? { sources: [...((ex as any)?.recipe?.sources ?? []), ...sources] } : {}) };
      const payload = { ...f, recipe: recipe as never, ingredients: f.ingredients as never, spec: f.spec as never };
      let error;
      if (ex) {
        await snapshotProduct(ex.id, userId, "قبل استيراد وصفة");
        ({ error } = await supabase.from("products").update(payload).eq("id", ex.id));
      } else {
        if (!payload.name.trim()) { fail++; continue; }
        ({ error } = await supabase.from("products").insert({ ...payload, category, created_by: userId }));
      }
      if (error) fail++; else ok++;
    }
    setSaving(false);
    if (ok) toast.success(`تم حفظ ${ok} وصفة${fail ? ` وتعذّر ${fail}` : ""}`); else toast.error("تعذّر حفظ الوصفات");
    if (ok) onBatchSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3" dir="rtl">
      <div className="absolute inset-0 bg-black/50" onClick={busy ? undefined : onClose} />
      <div className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-3 text-white">
          <h3 className="flex items-center gap-2 font-bold"><Sparkles className="size-4" /> استيراد وصفة من صورة أو ملف</h3>
          <button onClick={onClose} disabled={busy} className="rounded-md p-1 hover:bg-white/20" aria-label="إغلاق"><X className="size-5" /></button>
        </div>
        <div className="space-y-4 p-5">
          {!all && (
            <>
              <p className="text-sm text-slate-600">ارفع لقطة شاشة أو صورة أو PDF أو Word أو Excel للوصفة، وسيقرأها النظام ويعرضها لك للمراجعة قبل أي حفظ.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}><Upload className="size-4" /> اختيار ملف / صورة</Button>
                <Button type="button" variant="outline" onClick={() => camRef.current?.click()}><Camera className="size-4" /> تصوير بالكاميرا</Button>
              </div>
              <input ref={fileRef} type="file" multiple hidden accept="image/*,.pdf,.docx,.xlsx,.xls,.csv,.txt" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              <input ref={camRef} type="file" hidden accept="image/*" capture="environment" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              {files.length > 0 && (
                <ul className="space-y-1">
                  {files.map((f, i) => (
                    <li key={i} className="flex items-center gap-2 rounded-lg border bg-slate-50 px-3 py-1.5 text-sm">
                      <FileText className="size-4 shrink-0 text-slate-500" /><span className="min-w-0 flex-1 truncate" dir="auto">{f.name}</span>
                      <button onClick={() => setFiles((a) => a.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="حذف"><X className="size-4" /></button>
                    </li>
                  ))}
                </ul>
              )}
              <Textarea value={hint} onChange={(e) => setHint(e.target.value)} rows={2} placeholder="ملاحظة اختيارية للنظام (مثال: دي وصفة زبادي 125 جم، الكميات لـ 1000 كجم)" />
              <Button onClick={analyze} disabled={busy || !files.length} className="w-full">
                {busy ? <><Loader2 className="size-4 animate-spin" /> {msg || "جارٍ التحليل…"}</> : <><Sparkles className="size-4" /> قراءة الوصفة</>}
              </Button>
            </>
          )}
          {all && all.length > 1 && (
            <>
              <p className="text-sm text-slate-600">وجدت <b>{all.length}</b> وصفات في الملف. اختر ما تريد حفظه ولأي كارت:</p>
              <div className="space-y-2">
                {all.map((r, i) => (
                  <div key={i} className="space-y-1.5 rounded-xl border p-3 text-sm">
                    <label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={!!picked[i]?.on} onChange={(e) => setPicked((p) => ({ ...p, [i]: { ...p[i], on: e.target.checked } }))} /><span dir="auto">{r.productName}</span></label>
                    <div className="text-xs text-slate-600">{r.ingredients.length} خامة · {r.steps.length} خطوة{r.warnings?.length ? ` · ⚠️ ${r.warnings.length} ملاحظة` : ""}</div>
                    <select value={picked[i]?.target ?? "new"} onChange={(e) => setPicked((p) => ({ ...p, [i]: { ...p[i], target: e.target.value } }))} className="w-full rounded-md border bg-white px-2 py-1.5">
                      <option value="new">➕ منتج جديد</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                ))}
              </div>
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} /> استبدال الموجود</label>
                <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "merge"} onChange={() => setMode("merge")} /> دمج</label>
              </div>
              <p className="text-xs text-slate-500">تُحفظ نسخة سابقة تلقائيًا لكل منتج موجود قبل تعديله، ويمكنك الاسترجاع من سجل النسخ.</p>
              <div className="flex gap-2">
                <Button className="flex-1" disabled={saving} onClick={saveBatch}>{saving ? <><Loader2 className="size-4 animate-spin" /> جارٍ الحفظ…</> : "حفظ المحدد"}</Button>
                <Button variant="outline" disabled={saving} onClick={() => setAll(null)}>رجوع</Button>
              </div>
            </>
          )}
          {res && preview && (
            <>
              <div className="rounded-xl border bg-slate-50 p-3 text-sm">
                <div className="font-bold" dir="auto">{res.productName}</div>
                <div className="mt-1 text-slate-600">{preview.ingredients.length} خامة · {preview.recipe.steps.length} خطوة تصنيع · كمية الأساس {preview.base_quantity} {preview.base_unit}</div>
              </div>
              {res.warnings?.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <div className="mb-1 flex items-center gap-1.5 font-bold"><AlertTriangle className="size-4" /> راجع هذه النقاط</div>
                  <ul className="list-disc space-y-0.5 pr-5">{res.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul>
                </div>
              )}
              <label className="block space-y-1 text-sm">
                <span className="font-semibold">إضافة الوصفة إلى</span>
                <select value={target} onChange={(e) => setTarget(e.target.value)} className="w-full rounded-md border bg-white px-3 py-2">
                  <option value="new">➕ منتج جديد باسم «{res.productName}»</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.code ? ` (${p.code})` : ""}</option>)}
                </select>
                {existing && res.matchProductId === existing.id && <span className="text-xs text-emerald-700">تم التعرف على المنتج تلقائيًا من الاسم.</span>}
              </label>
              {existing && (
                <div className="space-y-2 rounded-xl border p-3 text-sm">
                  <div className="text-slate-600">«{existing.name}» عنده حاليًا {existing.ingredients.length} خامة و{existing.recipe.steps.length} خطوة.</div>
                  <label className="flex items-center gap-2"><input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} /> استبدال الخامات والخطوات بالوصفة الجديدة</label>
                  <label className="flex items-center gap-2"><input type="radio" checked={mode === "merge"} onChange={() => setMode("merge")} /> دمج: إضافة الجديد فقط والإبقاء على الموجود</label>
                </div>
              )}
              <p className="text-xs text-slate-500">ستفتح الوصفة في نموذج المنتج لتراجعها وتعدّلها، ولن يُحفظ شيء قبل ضغطك على «حفظ».</p>
              <div className="flex gap-2">
                <Button className="flex-1" onClick={() => onApply(existing, preview, files)}>مراجعة وحفظ</Button>
                <Button variant="outline" onClick={() => setRes(null)}>رجوع</Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

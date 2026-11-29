import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useDepartments, type Department } from "@/lib/departments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  Plus, Search, X, ArrowUp, ArrowDown, Eye, EyeOff, Pencil, Copy, Trash2, ExternalLink, ShieldCheck, Package, FileText,
  MessageSquare, Users, LayoutGrid, Rows3, Lock, Check, Loader2,
} from "lucide-react";

/* literal class names so Tailwind keeps them */
const GRADIENTS = [
  "from-orange-500 to-rose-500", "from-rose-500 to-fuchsia-500", "from-sky-500 to-cyan-500", "from-cyan-500 to-teal-500",
  "from-amber-500 to-orange-500", "from-yellow-500 to-amber-500", "from-emerald-500 to-teal-600", "from-lime-500 to-green-600",
  "from-indigo-500 to-violet-600", "from-blue-500 to-indigo-600", "from-purple-500 to-fuchsia-600", "from-slate-500 to-slate-700",
];
const EMOJIS = [
  "🏭", "🥤", "🧃", "🥛", "🧀", "🍦", "🍨", "🥐", "🍞", "🧁", "🍪", "🍰", "🧪", "🔬", "🧫", "🧴", "📋", "📚", "📦", "🚚", "🏷️", "🧊", "🔥", "⚙️",
  "🛠️", "🔧", "💧", "🌾", "🍅", "🥫", "🍫", "☕", "🧂", "🧼", "🧯", "🛡️", "📊", "🧾", "🗂️", "👷",
];
const TEMPLATES: Array<{ label: string; emoji: string; gradient: string; ar: string; en: string; desc: string }> = [
  { label: "قسم إنتاج", emoji: "🏭", gradient: "from-orange-500 to-rose-500", ar: "إنتاج ", en: " Production", desc: "وصفات وطرق التشغيل وخطوات الإنتاج" },
  { label: "قسم جودة", emoji: "🧪", gradient: "from-emerald-500 to-teal-600", ar: "جودة ", en: " Quality", desc: "اختبارات الجودة والتحاليل والتقارير" },
  { label: "المخازن", emoji: "📦", gradient: "from-amber-500 to-orange-500", ar: "المخازن", en: "Warehouse", desc: "الخامات والتخزين والصرف والجرد" },
  { label: "الصيانة", emoji: "🛠️", gradient: "from-slate-500 to-slate-700", ar: "الصيانة", en: "Maintenance", desc: "صيانة المعدات وسجلات الأعطال" },
  { label: "المعمل", emoji: "🔬", gradient: "from-cyan-500 to-teal-500", ar: "المعمل", en: "Laboratory", desc: "التحاليل الفيزيائية والكيميائية والميكروبيولوجية" },
  { label: "السلامة", emoji: "🛡️", gradient: "from-rose-500 to-fuchsia-500", ar: "السلامة والصحة المهنية", en: "Safety & Health", desc: "إجراءات السلامة والحوادث والتدريب" },
];

const slugify = (v: string) => v.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
type Counts = { products: number; docs: number; chats: number; users: number };
type Draft = { id?: string; key: string; title_ar: string; title_en: string; desc_ar: string; desc_en: string; emoji: string; gradient: string; is_active: boolean; is_system?: boolean };
const blank = (): Draft => ({ key: "", title_ar: "", title_en: "", desc_ar: "", desc_en: "", emoji: "🏭", gradient: GRADIENTS[0], is_active: true });
type Filter = "all" | "active" | "hidden" | "system" | "custom";

export function DepartmentsManager({ onOpenPerms }: { onOpenPerms?: () => void }) {
  const { departments, reload } = useDepartments();
  const [counts, setCounts] = useState<Record<string, Counts>>({});
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<"cards" | "list">("cards");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [del, setDel] = useState<Department | null>(null);
  const [busy, setBusy] = useState(false);

  const loadCounts = async () => {
    const [p, d, c, u] = await Promise.all([
      supabase.from("products").select("category").limit(10000),
      supabase.from("documents").select("category").eq("is_current", true).limit(10000),
      supabase.from("chat_threads").select("category").limit(10000),
      supabase.from("dept_permissions").select("category").eq("can_view", true).limit(10000),
    ]);
    const out: Record<string, Counts> = {};
    const bump = (rows: any[] | null, k: keyof Counts) => (rows ?? []).forEach((r) => { (out[r.category] ??= { products: 0, docs: 0, chats: 0, users: 0 })[k]++; });
    bump(p.data, "products"); bump(d.data, "docs"); bump(c.data, "chats"); bump(u.data, "users");
    setCounts(out);
  };
  useEffect(() => { void loadCounts(); }, []);

  const sorted = useMemo(() => [...departments].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)), [departments]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return sorted.filter((d) => {
      if (filter === "active" && d.is_active === false) return false;
      if (filter === "hidden" && d.is_active !== false) return false;
      if (filter === "system" && !d.is_system) return false;
      if (filter === "custom" && d.is_system) return false;
      return !s || [d.title_ar, d.title_en, d.key, d.desc_ar].some((x) => (x ?? "").toLowerCase().includes(s));
    });
  }, [sorted, q, filter]);
  const stats = {
    total: departments.length,
    active: departments.filter((d) => d.is_active !== false).length,
    hidden: departments.filter((d) => d.is_active === false).length,
    custom: departments.filter((d) => !d.is_system).length,
  };

  const openNew = (t?: (typeof TEMPLATES)[number]) => {
    setIsNew(true);
    setDraft(t ? { ...blank(), emoji: t.emoji, gradient: t.gradient, title_ar: t.ar.endsWith(" ") ? t.ar : t.ar, title_en: t.en.startsWith(" ") ? t.en.trim() : t.en, desc_ar: t.desc } : blank());
  };
  const openEdit = (d: Department) => {
    setIsNew(false);
    setDraft({ id: d.id, key: d.key, title_ar: d.title_ar, title_en: d.title_en, desc_ar: d.desc_ar, desc_en: d.desc_en, emoji: d.emoji, gradient: d.gradient, is_active: d.is_active !== false, is_system: d.is_system });
  };
  const duplicate = (d: Department) => {
    setIsNew(true);
    setDraft({ key: "", title_ar: `${d.title_ar} (نسخة)`, title_en: d.title_en ? `${d.title_en} (copy)` : "", desc_ar: d.desc_ar, desc_en: d.desc_en, emoji: d.emoji, gradient: d.gradient, is_active: true });
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.title_ar.trim()) return toast.error("اكتب اسم القسم بالعربية");
    setBusy(true);
    let error;
    if (isNew) {
      const key = slugify(draft.key || draft.title_en || "") || `dept-${Date.now().toString(36)}`;
      if (departments.some((x) => x.key === key)) { setBusy(false); return toast.error(`المُعرّف «${key}» مستخدم بالفعل، اختر معرّفًا آخر`); }
      const maxOrder = Math.max(0, ...departments.map((x) => x.sort_order ?? 0));
      ({ error } = await supabase.from("departments").insert({
        key, title_ar: draft.title_ar.trim(), title_en: draft.title_en.trim() || draft.title_ar.trim(), desc_ar: draft.desc_ar.trim(),
        desc_en: draft.desc_en.trim() || draft.desc_ar.trim(), emoji: draft.emoji || "🏭", gradient: draft.gradient, is_active: draft.is_active, sort_order: maxOrder + 10,
      }));
    } else {
      ({ error } = await supabase.from("departments").update({
        title_ar: draft.title_ar.trim(), title_en: draft.title_en.trim(), desc_ar: draft.desc_ar.trim(), desc_en: draft.desc_en.trim(),
        emoji: draft.emoji || "🏭", gradient: draft.gradient, is_active: draft.is_active,
      }).eq("id", draft.id!));
    }
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(isNew ? "تمت إضافة القسم" : "تم حفظ التعديلات");
    setDraft(null);
    await reload(); void loadCounts();
  };

  const toggle = async (d: Department) => {
    if (!d.id) return;
    const { error } = await supabase.from("departments").update({ is_active: d.is_active === false }).eq("id", d.id);
    if (error) return toast.error(error.message);
    toast.success(d.is_active === false ? "ظهر القسم في الرئيسية" : "تم إخفاء القسم من الرئيسية");
    await reload();
  };

  const move = async (d: Department, dir: -1 | 1) => {
    const i = sorted.findIndex((x) => x.key === d.key), j = i + dir;
    if (j < 0 || j >= sorted.length) return;
    const next = [...sorted]; [next[i], next[j]] = [next[j], next[i]];
    setBusy(true);
    const results = await Promise.all(next.map((x, n) => (x.id && x.sort_order !== (n + 1) * 10)
      ? supabase.from("departments").update({ sort_order: (n + 1) * 10 }).eq("id", x.id) : Promise.resolve({ error: null })));
    setBusy(false);
    if (results.some((r) => r.error)) toast.error("تعذّر حفظ الترتيب");
    await reload();
  };

  const remove = async () => {
    if (!del?.id) return;
    setBusy(true);
    const { error } = await supabase.from("departments").delete().eq("id", del.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("تم حذف القسم");
    setDel(null);
    await reload();
  };

  const copy = (t: string) => { void navigator.clipboard?.writeText(t).then(() => toast.success("تم نسخ المُعرّف")).catch(() => {}); };

  return (
    <div className="space-y-4">
      {/* header + stats */}
      <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold"><LayoutGrid className="size-5 text-primary" /> إدارة الأقسام</h2>
            <p className="mt-1 max-w-xl text-xs leading-6 text-muted-foreground">أي قسم تضيفه يظهر فورًا في الرئيسية ويحصل تلقائيًا على المنتجات والحاسبة والمستندات والدردشة الذكية ومصفوفة الصلاحيات.</p>
          </div>
          <Button onClick={() => openNew()}><Plus className="size-4" /> قسم جديد</Button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([["الكل", stats.total, "text-foreground"], ["ظاهر", stats.active, "text-emerald-600"], ["مخفي", stats.hidden, "text-amber-600"], ["أقسام مخصصة", stats.custom, "text-violet-600"]] as const).map(([l, n, c]) => (
            <div key={l} className="rounded-xl border bg-background px-3 py-2.5"><div className={`text-2xl font-extrabold ${c}`}>{n.toLocaleString("ar-EG")}</div><div className="text-xs text-muted-foreground">{l}</div></div>
          ))}
        </div>
      </div>

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو المُعرّف…" className="pr-9" />
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl border bg-card p-1">
          {([["all", "الكل"], ["active", "ظاهر"], ["hidden", "مخفي"], ["system", "أساسي"], ["custom", "مخصص"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${filter === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>
          ))}
        </div>
        <div className="flex rounded-xl border bg-card p-1">
          <button aria-label="بطاقات" onClick={() => setView("cards")} className={`rounded-lg p-1.5 ${view === "cards" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}><LayoutGrid className="size-4" /></button>
          <button aria-label="قائمة" onClick={() => setView("list")} className={`rounded-lg p-1.5 ${view === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}><Rows3 className="size-4" /></button>
        </div>
      </div>
      {filter === "all" && !q && <p className="text-xs text-muted-foreground">رتّب الأقسام بالأسهم، وهذا هو ترتيب ظهورها في الرئيسية.</p>}

      {shown.length === 0 && <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">لا توجد أقسام مطابقة.</div>}

      <div className={view === "cards" ? "grid gap-3 md:grid-cols-2 xl:grid-cols-3" : "space-y-2"}>
        {shown.map((d) => {
          const c = counts[d.key] ?? { products: 0, docs: 0, chats: 0, users: 0 };
          const hidden = d.is_active === false;
          const idx = sorted.findIndex((x) => x.key === d.key);
          const canMove = filter === "all" && !q;
          const actions = (
            <div className="flex flex-wrap items-center gap-1">
              {canMove && <>
                <IconBtn label="تحريك لأعلى" disabled={busy || idx === 0} onClick={() => move(d, -1)}><ArrowUp className="size-4" /></IconBtn>
                <IconBtn label="تحريك لأسفل" disabled={busy || idx === sorted.length - 1} onClick={() => move(d, 1)}><ArrowDown className="size-4" /></IconBtn>
              </>}
              <IconBtn label="تعديل" onClick={() => openEdit(d)}><Pencil className="size-4" /></IconBtn>
              <IconBtn label={hidden ? "إظهار" : "إخفاء"} onClick={() => toggle(d)}>{hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</IconBtn>
              <IconBtn label="نسخ كقسم جديد" onClick={() => duplicate(d)}><Copy className="size-4" /></IconBtn>
              {d.is_system
                ? <span className="grid size-8 place-items-center text-muted-foreground" title="قسم أساسي لا يُحذف"><Lock className="size-4" /></span>
                : <IconBtn label="حذف" danger onClick={() => setDel(d)}><Trash2 className="size-4" /></IconBtn>}
            </div>
          );
          if (view === "list") return (
            <div key={d.key} className={`flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 ${hidden ? "opacity-70" : ""}`}>
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${d.gradient} text-xl text-white`}>{d.emoji}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-bold">{d.title_ar}<Badges d={d} /></div>
                <div className="truncate text-xs text-muted-foreground" dir="ltr">{d.key} · {c.products} منتج · {c.docs} مستند</div>
              </div>
              {actions}
            </div>
          );
          return (
            <div key={d.key} className={`overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:shadow-md ${hidden ? "opacity-75" : ""}`}>
              <div className={`relative bg-gradient-to-br ${d.gradient} px-4 py-4 text-white`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="grid size-12 place-items-center rounded-2xl bg-white/20 text-2xl backdrop-blur">{d.emoji}</span>
                  <Badges d={d} onDark />
                </div>
                <div className="mt-3 text-lg font-extrabold leading-tight">{d.title_ar}</div>
                <div className="text-xs text-white/80" dir="ltr">{d.title_en}</div>
              </div>
              <div className="space-y-3 p-4">
                <p className="line-clamp-2 min-h-[2.5rem] text-sm leading-5 text-muted-foreground">{d.desc_ar || "بدون وصف"}</p>
                <div className="grid grid-cols-4 gap-1.5 text-center">
                  <Stat icon={<Package className="size-3.5" />} n={c.products} l="منتج" />
                  <Stat icon={<FileText className="size-3.5" />} n={c.docs} l="مستند" />
                  <Stat icon={<MessageSquare className="size-3.5" />} n={c.chats} l="محادثة" />
                  <Stat icon={<Users className="size-3.5" />} n={c.users} l="مستخدم" />
                </div>
                <button onClick={() => copy(d.key)} className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted/70" dir="ltr" title="نسخ المُعرّف"><Copy className="size-3" />{d.key}</button>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  {actions}
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => onOpenPerms?.()} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10"><ShieldCheck className="size-3.5" /> الصلاحيات</button>
                    <Link to="/dept/$category" params={{ category: d.key }} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10"><ExternalLink className="size-3.5" /> فتح</Link>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* editor */}
      {draft && (
        <Modal onClose={() => !busy && setDraft(null)} title={isNew ? "إضافة قسم جديد" : `تعديل «${draft.title_ar}»`}>
          <div className="space-y-4">
            {isNew && (
              <div>
                <Label className="mb-1.5 block text-xs">ابدأ من قالب جاهز</Label>
                <div className="flex flex-wrap gap-1.5">
                  {TEMPLATES.map((t) => (
                    <button key={t.label} type="button" onClick={() => openNew(t)} className="rounded-full border bg-background px-3 py-1 text-xs font-semibold hover:bg-muted">{t.emoji} {t.label}</button>
                  ))}
                </div>
              </div>
            )}
            {/* live preview */}
            <div className={`rounded-2xl bg-gradient-to-br ${draft.gradient} p-4 text-white shadow-md ${draft.is_active ? "" : "opacity-60"}`}>
              <div className="flex items-center gap-3">
                <span className="grid size-12 place-items-center rounded-2xl bg-white/20 text-2xl">{draft.emoji || "🏭"}</span>
                <div className="min-w-0">
                  <div className="truncate text-lg font-extrabold">{draft.title_ar || "اسم القسم"}</div>
                  <div className="truncate text-xs text-white/80">{draft.desc_ar || "وصف القسم يظهر هنا"}</div>
                </div>
              </div>
              <div className="mt-2 text-[10px] text-white/70">هكذا يظهر القسم في الصفحة الرئيسية{draft.is_active ? "" : " (مخفي حاليًا)"}</div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <F label="الاسم بالعربية *"><Input value={draft.title_ar} onChange={(e) => setDraft({ ...draft, title_ar: e.target.value })} placeholder="مثال: إنتاج الآيس كريم" /></F>
              <F label="الاسم بالإنجليزية"><Input dir="ltr" value={draft.title_en} onChange={(e) => setDraft({ ...draft, title_en: e.target.value })} placeholder="Ice Cream Production" /></F>
              <F label="وصف مختصر (عربي)"><Input value={draft.desc_ar} onChange={(e) => setDraft({ ...draft, desc_ar: e.target.value })} /></F>
              <F label="Description (EN)"><Input dir="ltr" value={draft.desc_en} onChange={(e) => setDraft({ ...draft, desc_en: e.target.value })} /></F>
              <F label={isNew ? "المُعرّف (اختياري)" : "المُعرّف (لا يتغيّر)"} hint={isNew ? "حروف إنجليزية وأرقام وشرطات. يُنشأ تلقائيًا إن تركته فارغًا، ولا يمكن تغييره لاحقًا." : "مرتبط بالمنتجات والمستندات والصلاحيات، لذلك لا يمكن تعديله."}>
                <Input dir="ltr" value={draft.key} disabled={!isNew} onChange={(e) => setDraft({ ...draft, key: slugify(e.target.value) })} placeholder="icecream-production" />
              </F>
              <F label="ظهور القسم في الرئيسية">
                <label className="flex h-10 items-center justify-between rounded-md border bg-background px-3 text-sm">
                  <span>{draft.is_active ? "ظاهر" : "مخفي"}</span><Switch checked={draft.is_active} onCheckedChange={(v) => setDraft({ ...draft, is_active: v })} />
                </label>
              </F>
            </div>
            <F label="الأيقونة">
              <div className="flex flex-wrap items-center gap-1.5">
                <Input value={draft.emoji} maxLength={4} onChange={(e) => setDraft({ ...draft, emoji: e.target.value })} className="w-20 text-center text-lg" />
                {EMOJIS.map((e) => (
                  <button key={e} type="button" onClick={() => setDraft({ ...draft, emoji: e })} className={`grid size-9 place-items-center rounded-lg border text-lg hover:bg-muted ${draft.emoji === e ? "border-primary bg-primary/10" : ""}`}>{e}</button>
                ))}
              </div>
            </F>
            <F label="اللون">
              <div className="flex flex-wrap gap-2">
                {GRADIENTS.map((g) => (
                  <button key={g} type="button" aria-label={g} onClick={() => setDraft({ ...draft, gradient: g })}
                    className={`relative h-9 w-14 rounded-lg bg-gradient-to-br ${g} ${draft.gradient === g ? "ring-2 ring-primary ring-offset-2" : ""}`}>
                    {draft.gradient === g && <Check className="absolute inset-0 m-auto size-4 text-white" />}
                  </button>
                ))}
              </div>
            </F>
            <div className="flex gap-2 border-t pt-4">
              <Button onClick={save} disabled={busy} className="flex-1">{busy ? <Loader2 className="size-4 animate-spin" /> : null}{isNew ? "إضافة القسم" : "حفظ التعديلات"}</Button>
              <Button variant="outline" onClick={() => setDraft(null)} disabled={busy}>إلغاء</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* delete */}
      {del && <DeleteDialog dept={del} counts={counts[del.key]} busy={busy} onCancel={() => setDel(null)} onConfirm={remove} />}
    </div>
  );
}

function Badges({ d, onDark }: { d: Department; onDark?: boolean }) {
  const base = onDark ? "bg-white/20 text-white" : "bg-muted text-muted-foreground";
  return (
    <span className="flex flex-wrap gap-1">
      {d.is_system && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${base}`}>أساسي</span>}
      {d.is_active === false && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${onDark ? "bg-black/30 text-white" : "bg-amber-500/15 text-amber-700"}`}>مخفي</span>}
    </span>
  );
}
function Stat({ icon, n, l }: { icon: React.ReactNode; n: number; l: string }) {
  return <div className="rounded-lg bg-muted/60 px-1 py-1.5"><div className="flex items-center justify-center gap-1 text-sm font-bold">{icon}{n.toLocaleString("ar-EG")}</div><div className="text-[10px] text-muted-foreground">{l}</div></div>;
}
function IconBtn({ children, label, onClick, disabled, danger }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
    className={`grid size-8 place-items-center rounded-lg transition hover:bg-muted disabled:opacity-30 ${danger ? "text-destructive hover:bg-destructive/10" : "text-muted-foreground hover:text-foreground"}`}>{children}</button>;
}
function F({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div className="min-w-0"><Label className="mb-1.5 block text-xs">{label}</Label>{children}{hint && <p className="mt-1 text-[11px] leading-4 text-muted-foreground">{hint}</p>}</div>;
}
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" dir="rtl">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-card shadow-2xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-card px-5 py-3">
          <h3 className="font-bold">{title}</h3>
          <button onClick={onClose} className="rounded-md p-1 hover:bg-muted" aria-label="إغلاق"><X className="size-5" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
function DeleteDialog({ dept, counts, busy, onCancel, onConfirm }: { dept: Department; counts?: Counts; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  const [typed, setTyped] = useState("");
  const has = counts && (counts.products || counts.docs || counts.chats);
  return (
    <Modal title="حذف القسم" onClose={onCancel}>
      <div className="space-y-3 text-sm">
        <p>سيُحذف القسم <b>«{dept.title_ar}»</b> من الرئيسية والقوائم.</p>
        {has ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
            يحتوي حاليًا على {counts!.products} منتج و{counts!.docs} مستند و{counts!.chats} محادثة. تبقى هذه البيانات محفوظة في قاعدة البيانات لكنها لن تظهر في أي قسم، ولن تُنقل تلقائيًا. إن كنت لا تريد ذلك فاكتفِ بإخفاء القسم.
          </div>
        ) : <p className="text-muted-foreground">القسم فارغ ولا يحتوي بيانات.</p>}
        <F label={`اكتب المُعرّف «${dept.key}» للتأكيد`}><Input dir="ltr" value={typed} onChange={(e) => setTyped(e.target.value)} /></F>
        <div className="flex gap-2">
          <Button variant="destructive" disabled={busy || typed.trim() !== dept.key} onClick={onConfirm} className="flex-1">{busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} حذف نهائي</Button>
          <Button variant="outline" onClick={onCancel} disabled={busy}>إلغاء</Button>
        </div>
      </div>
    </Modal>
  );
}

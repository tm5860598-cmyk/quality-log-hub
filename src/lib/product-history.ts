import { supabase } from "@/integrations/supabase/client";
import { uploadProductImage } from "@/lib/product-media";

export type VersionRow = { id: string; version: number; snapshot: any; change_note: string | null; created_at: string; created_by: string };

/** Stores the product as it is NOW (call before updating it). Never blocks the save: returns false on failure. */
export async function snapshotProduct(productId: string, userId: string, note: string): Promise<boolean> {
  try {
    const { data: product } = await supabase.from("products").select("*").eq("id", productId).single();
    if (!product) return false;
    const { data } = await supabase.from("product_versions").select("version").eq("product_id", productId).order("version", { ascending: false }).limit(1);
    const next = (data?.[0]?.version ?? 0) + 1;
    const { id, created_at, updated_at, created_by, ...snap } = product;
    void id; void created_at; void updated_at; void created_by;
    const { error } = await supabase.from("product_versions").insert({
      product_id: productId, version: next, category: product.category, snapshot: snap as never, change_note: note, created_by: userId,
    });
    return !error;
  } catch { return false; }
}

export async function listVersions(productId: string): Promise<VersionRow[]> {
  const { data, error } = await supabase.from("product_versions").select("*").eq("product_id", productId).order("version", { ascending: false }).limit(30);
  if (error) throw error;
  return (data ?? []) as unknown as VersionRow[];
}

export type SourceFile = { path: string; name: string; at: string };
/** Uploads the original recipe files (not the downscaled copies) so they stay attached to the product. */
export async function uploadSources(files: File[], userId: string): Promise<SourceFile[]> {
  const out: SourceFile[] = [];
  for (const f of files) {
    try { out.push({ path: await uploadProductImage(f, userId), name: f.name, at: new Date().toISOString() }); } catch { /* storage policy / size: skip */ }
  }
  return out;
}

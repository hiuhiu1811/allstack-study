// Đọc mẫu quy định trình bày của các trường (bảng word_templates). Chỉ đọc thông số, không gửi file.
import { supabase } from "./supabase.ts";
import { normalizeSpec, type FormatSpec } from "./docx/spec.ts";

export interface WordTemplate {
  id: string;
  name: string;
  spec: FormatSpec;
}

/** Chế độ thử hoặc chưa chạy 04-cong-cu.sql: trả về danh sách rỗng. */
export async function listWordTemplates(): Promise<WordTemplate[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("word_templates").select("id,name,spec").order("name");
  if (error) return [];
  return (data ?? []).map((r) => ({ id: r.id as string, name: r.name as string, spec: normalizeSpec(r.spec) }));
}

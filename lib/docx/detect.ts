// Nhận diện chương/mục/tên bảng/hình theo chữ. Hàm thuần.

/** Tiêu đề phần đầu (trước chương 1) và phần cuối: định dạng như Chương nhưng không đánh số. */
const FRONT_TITLES = [
  "LỜI CẢM ƠN", "LỜI CAM ĐOAN", "LỜI MỞ ĐẦU", "LỜI NÓI ĐẦU", "MỞ ĐẦU", "MỤC LỤC",
  "DANH MỤC", "DANH SÁCH", "TÓM TẮT", "NHẬN XÉT", "BẢNG KÝ HIỆU", "KÝ HIỆU VIẾT TẮT", "ABSTRACT",
];
const BACK_TITLES = ["KẾT LUẬN", "TÀI LIỆU THAM KHẢO", "PHỤ LỤC"];

function upper(s: string): string {
  return s.normalize("NFC").trim().toLocaleUpperCase("vi");
}

function isAllCaps(s: string): boolean {
  return s === s.toLocaleUpperCase("vi") && /\p{L}/u.test(s);
}

/** Tiêu đề thuộc phần đầu (Lời cảm ơn, Mục lục, Danh mục bảng...) */
export function isFrontTitle(text: string): boolean {
  const raw = text.normalize("NFC").trim().replace(/[.:]+$/, "");
  const t = upper(raw);
  if (t.length > 80 || /[!?;,]$/.test(raw) || /\t|\.{4,}/.test(raw)) return false;
  return FRONT_TITLES.some((k) => {
    if (t === k) return true;
    if (!t.startsWith(k + " ")) return false;
    // "DANH MỤC CÁC TỪ VIẾT TẮT", "Danh mục bảng"; các tiêu đề khác phải viết hoa hết
    return k.startsWith("DANH") || isAllCaps(raw);
  });
}

/** Kết luận, Tài liệu tham khảo, Phụ lục: cùng cấp Chương, nằm ở phần nội dung. */
export function isBackTitle(text: string): boolean {
  const raw = text.normalize("NFC").trim().replace(/[.:]+$/, "");
  const t = upper(raw);
  if (t.length > 80 || /\t|\.{4,}/.test(raw) || t.includes("CHƯƠNG")) return false;
  if (BACK_TITLES.includes(t)) return true;
  if (/^PHỤ LỤC\s+([0-9]{1,2}|[A-Z]|[IVX]{1,4})\b/u.test(t)) return true;
  // "KẾT LUẬN VÀ KIẾN NGHỊ" (viết hoa hết)
  return isAllCaps(raw) && BACK_TITLES.some((k) => t.startsWith(k + " "));
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
export function romanToInt(s: string): number {
  let total = 0;
  const u = s.toUpperCase();
  for (let i = 0; i < u.length; i++) {
    const v = ROMAN[u[i]] ?? 0;
    const next = ROMAN[u[i + 1]] ?? 0;
    total += v < next ? -v : v;
  }
  return total;
}

/** Số chương nếu đoạn là "CHƯƠNG 2", "Chương II: ...", ngược lại null. */
export function chapterNumber(text: string): number | null {
  const m = /^\s*CHƯƠNG\s+(\d{1,2}|[IVXLC]{1,6})\b/u.exec(upper(text));
  if (!m) return null;
  return /^\d/.test(m[1]) ? Number(m[1]) : romanToInt(m[1]);
}

/**
 * Cấp tiêu đề theo mẫu chữ: 1 = Chương, 2 = Mục "1.1", 3 = Tiểu mục "1.1.1".
 * Chỉ xét đoạn ngắn để không nhầm câu văn bắt đầu bằng số.
 */
export function headingLevelFromText(text: string): 1 | 2 | 3 | null {
  const t = text.normalize("NFC").trim();
  if (!t || t.length > 160) return null;
  // Dòng mục lục gõ tay ("1.1 Giới thiệu ....... 5") không phải tiêu đề
  if (/\t|\.{4,}|…{2,}/.test(t)) return null;
  if (chapterNumber(t) !== null) return 1;
  if (isFrontTitle(t) || isBackTitle(t)) return 1;
  // Không coi là tiêu đề nếu kết thúc như câu văn dài hoặc là số thập phân "1.5 triệu"
  // Tên mục bắt đầu bằng chữ hoa: "1.1 Giới thiệu", không nhận "1.5 triệu đồng..."
  if (/^\d{1,2}\.\d{1,2}\.\d{1,2}\.?\s+\p{Lu}/u.test(t) && !/[;,]$/.test(t)) return 3;
  if (/^\d{1,2}\.\d{1,2}\.?\s+\p{Lu}/u.test(t) && t.length <= 120 && !/[.;,]$/.test(t)) return 2;
  return null;
}

/** Cấp tiêu đề theo tên style Word: "heading 1", "Heading1", "Tiêu đề 1"... */
export function headingLevelFromStyle(styleId: string, styleName: string): 1 | 2 | 3 | null {
  for (const s of [styleName, styleId]) {
    const m = /^(?:heading|tiêu\s*đề|title)\s*([1-9])$/iu.exec(s.trim());
    if (m) {
      const n = Number(m[1]);
      return n <= 1 ? 1 : n === 2 ? 2 : 3;
    }
  }
  return null;
}

export interface CaptionInfo {
  kind: "table" | "figure";
  /** Có dấu ":" "." "-" sau số (dấu hiệu chắc chắn là tên bảng/hình) */
  hasSep: boolean;
  label: string; // "Bảng", "Hình", "Biểu đồ", "Sơ đồ"
  rest: string; // phần tên sau số
}

/** Nhận ra tên bảng/hình đã có: "Bảng 1. Abc", "Hình 2.3 - Xyz", "Biểu đồ 1: ..." */
export function captionInfo(text: string): CaptionInfo | null {
  const t = text.normalize("NFC").trim();
  const m = /^(Bảng|Hình|Biểu đồ|Sơ đồ|Đồ thị)\s+(\d+(?:[.\-]\d+)*)\s*([:.\-–—]?)\s*(.*)$/iu.exec(t);
  if (!m || t.length > 300 || /\t|\.{4,}/.test(t)) return null;
  const raw = m[1];
  const label = raw[0].toUpperCase() + raw.slice(1).toLowerCase();
  return { kind: label === "Bảng" ? "table" : "figure", hasSep: !!m[3], label, rest: m[4].trim() };
}

/** Bỏ số đầu tiêu đề: "1.2. Thực trạng" -> "Thực trạng", "CHƯƠNG 2: CƠ SỞ" -> "CƠ SỞ" */
export function stripHeadingNumber(text: string): string {
  return text
    .normalize("NFC")
    .trim()
    .replace(/^CHƯƠNG\s+(\d+|[IVXLC]+)\s*[:.\-–]?\s*/iu, "")
    .replace(/^\d+(\.\d+)*\.?\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Chữ thường kiểu câu cho tiêu đề viết hoa toàn bộ: "CƠ SỞ LÝ LUẬN" -> "Cơ sở lý luận" */
export function sentenceCase(text: string): string {
  const t = text.trim();
  if (!t) return t;
  if (t !== t.toLocaleUpperCase("vi")) return t;
  const low = t.toLocaleLowerCase("vi");
  return low[0].toLocaleUpperCase("vi") + low.slice(1);
}

export function captionNumber(chapter: number, index: number): string {
  return chapter > 0 ? `${chapter}.${index}` : String(index);
}

/** Tên tự đặt cho bảng: số theo chương + tiêu đề mục chứa nó + các cột hàng tiêu đề. */
export function autoTableName(section: string, headerCells: string[]): string {
  const sec = sentenceCase(stripHeadingNumber(section));
  const cells = headerCells.map((c) => c.trim()).filter(Boolean);
  let cols = cells.slice(0, 5).join(", ");
  if (cells.length > 5) cols += ", …";
  if (cols.length > 90) cols = cols.slice(0, 88).trimEnd() + "…";
  if (sec && cols) return `${sec} (${cols})`;
  return sec || (cols ? `Bảng gồm ${cols}` : "Chưa đặt tên");
}

export function autoFigureName(section: string): string {
  return sentenceCase(stripHeadingNumber(section)) || "Chưa đặt tên";
}

/** Gộp khoảng trắng thừa. prevSpace: ký tự trước đó (ở run trước) đã là khoảng trắng chưa. */
export function collapseSpaces(text: string, prevSpace: boolean): string {
  let s = text.replace(/[  ]{2,}/g, " ");
  if (prevSpace) s = s.replace(/^ +/, "");
  return s;
}

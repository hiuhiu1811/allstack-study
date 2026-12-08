// Quy định trình bày tiểu luận, khóa luận. Hàm thuần, không gọi mạng.

export type Align = "both" | "left" | "center" | "right";

export interface HeadingSpec {
  size: number; // cỡ chữ (pt)
  bold: boolean;
  italic: boolean;
  caps: boolean; // in hoa
  align: Align;
}

export interface FormatSpec {
  /** Lề trang (cm) */
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  font: string;
  size: number; // cỡ chữ thân bài (pt)
  lineSpacing: number; // 1, 1.15, 1.5, 2...
  firstLine: number; // thụt đầu dòng (cm)
  spaceAfter: number; // khoảng cách sau đoạn (pt)
  align: Align;
  tableSize: number; // cỡ chữ trong bảng (pt)
  h1: HeadingSpec; // Chương
  h2: HeadingSpec; // Mục
  h3: HeadingSpec; // Tiểu mục
  chapterNewPage: boolean; // mỗi chương sang trang mới
  /** Dấu sau số bảng/hình: "Bảng 2.1: ..." */
  captionSep: string;
  pageNumberAlign: "center" | "right";
  frontRoman: "lowerRoman" | "upperRoman"; // i, ii, iii hay I, II, III
}

export const DEFAULT_SPEC: FormatSpec = {
  marginLeft: 3,
  marginRight: 2,
  marginTop: 2,
  marginBottom: 2,
  font: "Times New Roman",
  size: 13,
  lineSpacing: 1.5,
  firstLine: 1,
  spaceAfter: 6,
  align: "both",
  tableSize: 13,
  h1: { size: 14, bold: true, italic: false, caps: true, align: "center" },
  h2: { size: 13, bold: true, italic: false, caps: false, align: "left" },
  h3: { size: 13, bold: true, italic: true, caps: false, align: "left" },
  chapterNewPage: true,
  captionSep: ":",
  pageNumberAlign: "center",
  frontRoman: "lowerRoman",
};

const ALIGNS: Align[] = ["both", "left", "center", "right"];

function num(v: unknown, def: number, min: number, max: number): number {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function heading(v: unknown, def: HeadingSpec): HeadingSpec {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    size: num(o.size, def.size, 8, 40),
    bold: typeof o.bold === "boolean" ? o.bold : def.bold,
    italic: typeof o.italic === "boolean" ? o.italic : def.italic,
    caps: typeof o.caps === "boolean" ? o.caps : def.caps,
    align: ALIGNS.includes(o.align as Align) ? (o.align as Align) : def.align,
  };
}

/** Nhận JSON bất kỳ (từ CSDL hoặc form) và trả về quy định hợp lệ; thiếu/sai thì lấy mặc định. */
export function normalizeSpec(input: unknown): FormatSpec {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const d = DEFAULT_SPEC;
  const font = typeof o.font === "string" && o.font.trim() ? o.font.trim().slice(0, 60) : d.font;
  const sep = typeof o.captionSep === "string" && [":", ".", "-", "–"].includes(o.captionSep.trim()) ? o.captionSep.trim() : d.captionSep;
  return {
    marginLeft: num(o.marginLeft, d.marginLeft, 0, 8),
    marginRight: num(o.marginRight, d.marginRight, 0, 8),
    marginTop: num(o.marginTop, d.marginTop, 0, 8),
    marginBottom: num(o.marginBottom, d.marginBottom, 0, 8),
    font,
    size: num(o.size, d.size, 8, 30),
    lineSpacing: num(o.lineSpacing, d.lineSpacing, 1, 3),
    firstLine: num(o.firstLine, d.firstLine, 0, 5),
    spaceAfter: num(o.spaceAfter, d.spaceAfter, 0, 30),
    align: ALIGNS.includes(o.align as Align) ? (o.align as Align) : d.align,
    tableSize: num(o.tableSize, d.tableSize, 8, 30),
    h1: heading(o.h1, d.h1),
    h2: heading(o.h2, d.h2),
    h3: heading(o.h3, d.h3),
    chapterNewPage: typeof o.chapterNewPage === "boolean" ? o.chapterNewPage : d.chapterNewPage,
    captionSep: sep,
    pageNumberAlign: o.pageNumberAlign === "right" ? "right" : "center",
    frontRoman: o.frontRoman === "upperRoman" ? "upperRoman" : "lowerRoman",
  };
}

/** 1 cm = 567 twip (đơn vị của Word) */
export function cmToTwip(cm: number): number {
  return Math.round(cm * 566.929);
}

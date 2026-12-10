// Trình bày tiểu luận, khóa luận: đọc file .docx, sửa XML, đóng gói lại.
// Chạy hoàn toàn trên máy người dùng (trình duyệt), không gửi file đi đâu.

import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { cmToTwip, type FormatSpec, type HeadingSpec } from "./spec.ts";
import {
  autoFigureName, autoTableName, captionInfo, captionNumber, chapterNumber, collapseSpaces,
  headingLevelFromStyle, headingLevelFromText, isBackTitle, isFrontTitle, type CaptionInfo,
} from "./detect.ts";
import {
  CT, MC, PKG_REL, PPR_ORDER, R, RPR_ORDER, SECT_ORDER, TBLPR_ORDER, TRPR_ORDER, W, WP,
  escapeXml, hasAncestor, isW, kids, mk, paraText, prOf, put, runsOf, setW, stylePart, wAll, wAttr, wChild, wKids, type El,
} from "./xml.ts";

export const MAX_BYTES = 20 * 1024 * 1024;

export interface DocxReport {
  paragraphs: number; // số đoạn đã chỉnh
  headings: { h1: number; h2: number; h3: number };
  tables: number;
  images: number;
  spacesFixed: number; // số đoạn đã bỏ khoảng trắng thừa
  emptyRemoved: number; // số dòng trống/ngắt trang thừa đã xóa
  captionsAdded: string[]; // tên bảng/hình tự đặt (tô vàng)
  captionsRenumbered: { from: string; to: string }[];
  captionsMoved: number;
  parts: { cover: number; front: number; content: number; frontStart: string; contentStart: string };
  manual: string[]; // việc cần sửa tay
}

interface StyleInfo {
  name: string;
  basedOn: string;
  outline: number | null;
  numbered: boolean;
}

type Part = "cover" | "front" | "content";

interface Block {
  el: El;
  kind: "p" | "tbl" | "other";
  part: Part;
  level: 1 | 2 | 3 | null;
  caption: CaptionInfo | null;
  figure: boolean;
  removed?: boolean;
}

const SYMBOL_FONTS = /symbol|wingdings|webdings|courier new|marlett/i;

function parse(xml: string): Document {
  return new DOMParser().parseFromString(xml, "application/xml") as unknown as Document;
}
function serialize(doc: Document): string {
  return new XMLSerializer().serializeToString(doc as unknown as Node);
}

// ---------------- Styles ----------------

function readStyles(doc: Document | null): Map<string, StyleInfo> {
  const map = new Map<string, StyleInfo>();
  if (!doc) return map;
  for (const s of wAll(doc, "style")) {
    const id = wAttr(s, "styleId");
    const pPr = wChild(s, "pPr");
    const ol = pPr ? wChild(pPr, "outlineLvl") : null;
    map.set(id, {
      name: wAttr(wChild(s, "name"), "val"),
      basedOn: wAttr(wChild(s, "basedOn"), "val"),
      outline: ol ? Number(wAttr(ol, "val")) : null,
      numbered: !!(pPr && wChild(pPr, "numPr")),
    });
  }
  return map;
}

function styleLevel(styles: Map<string, StyleInfo>, id: string): 1 | 2 | 3 | null {
  for (let i = 0, cur = id; cur && i < 6; i++) {
    const s = styles.get(cur);
    if (!s) return headingLevelFromStyle(cur, "");
    const lv = headingLevelFromStyle(cur, s.name);
    if (lv) return lv;
    if (s.outline !== null && s.outline >= 0 && s.outline <= 2) return (s.outline + 1) as 1 | 2 | 3;
    cur = s.basedOn;
  }
  return null;
}

function styleNameOf(styles: Map<string, StyleInfo>, id: string): string {
  return (styles.get(id)?.name || id).toLowerCase();
}

function fontAttrs(font: string): Record<string, string> {
  return { ascii: font, hAnsi: font, cs: font, eastAsia: font };
}

function setRunFormat(rPr: El, font: string, size: number, extra?: { b?: boolean; i?: boolean; caps?: boolean; black?: boolean }) {
  put(rPr, "rFonts", RPR_ORDER, fontAttrs(font));
  const half = String(Math.round(size * 2));
  put(rPr, "sz", RPR_ORDER, { val: half });
  put(rPr, "szCs", RPR_ORDER, { val: half });
  if (!extra) return;
  const flag = (name: string, v: boolean | undefined) => {
    if (v === undefined) return;
    put(rPr, name, RPR_ORDER, v ? {} : { val: "0" });
  };
  flag("b", extra.b);
  flag("bCs", extra.b);
  flag("i", extra.i);
  flag("iCs", extra.i);
  flag("caps", extra.caps);
  if (extra.black) put(rPr, "color", RPR_ORDER, { val: "000000" });
}

function headingPPr(pPr: El, h: HeadingSpec, level: number, spec: FormatSpec, keepInd: boolean) {
  put(pPr, "keepNext", PPR_ORDER, {});
  put(pPr, "spacing", PPR_ORDER, {
    before: level === 1 ? "240" : "120", after: "120",
    line: String(Math.round(spec.lineSpacing * 240)), lineRule: "auto",
  });
  if (!keepInd) put(pPr, "ind", PPR_ORDER, { left: "0", firstLine: "0" });
  put(pPr, "jc", PPR_ORDER, { val: h.align });
  put(pPr, "outlineLvl", PPR_ORDER, { val: String(level - 1) });
}

/** Sửa styles.xml: font mặc định, Normal, Heading 1-3, Caption. Trả về id style dùng được. */
function fixStyles(doc: Document, spec: FormatSpec) {
  const root = doc.documentElement as unknown as El;
  const all = wAll(doc, "style");
  // Mặc định toàn văn bản
  let defaults = wChild(root, "docDefaults");
  if (!defaults) {
    defaults = mk(doc, "docDefaults");
    root.insertBefore(defaults, root.firstChild);
  }
  const rDef = prOf(prOf(defaults, "rPrDefault"), "rPr");
  setRunFormat(rDef, spec.font, spec.size);
  // pPrDefault phải đứng sau rPrDefault
  let pDefWrap = wChild(defaults, "pPrDefault");
  if (!pDefWrap) {
    pDefWrap = mk(doc, "pPrDefault");
    defaults.appendChild(pDefWrap);
  }
  const pDef = prOf(pDefWrap, "pPr");
  put(pDef, "spacing", PPR_ORDER, { after: String(spec.spaceAfter * 20), line: String(Math.round(spec.lineSpacing * 240)), lineRule: "auto" });

  const byName = (n: string) => all.find((s) => wAttr(wChild(s, "name"), "val").toLowerCase() === n) ?? null;
  const normal = all.find((s) => wAttr(s, "type") === "paragraph" && ["1", "true"].includes(wAttr(s, "default"))) ?? byName("normal");
  const normalId = normal ? wAttr(normal, "styleId") : "";
  if (normal) {
    setRunFormat(stylePart(normal, "rPr"), spec.font, spec.size, { black: true });
    put(stylePart(normal, "pPr"), "spacing", PPR_ORDER, {
      after: String(spec.spaceAfter * 20), line: String(Math.round(spec.lineSpacing * 240)), lineRule: "auto",
    });
  }

  function ensure(name: string, id: string, extra: (s: El) => void): { id: string; numbered: boolean } {
    let s = byName(name) ?? all.find((x) => wAttr(x, "styleId") === id) ?? null;
    if (!s) {
      s = mk(doc, "style", { type: "paragraph", styleId: id });
      put(s, "name", STYLE_ORDER_LOCAL, { val: name });
      if (normalId) {
        put(s, "basedOn", STYLE_ORDER_LOCAL, { val: normalId });
        put(s, "next", STYLE_ORDER_LOCAL, { val: normalId });
      }
      put(s, "qFormat", STYLE_ORDER_LOCAL, {});
      root.appendChild(s);
    }
    extra(s);
    const pPr = wChild(s, "pPr");
    return { id: wAttr(s, "styleId"), numbered: !!(pPr && wChild(pPr, "numPr")) };
  }

  const heads = ([1, 2, 3] as const).map((lv) => {
    const h = [spec.h1, spec.h2, spec.h3][lv - 1];
    return ensure(`heading ${lv}`, `Heading${lv}`, (s) => {
      const pPr = stylePart(s, "pPr");
      headingPPr(pPr, h, lv, spec, !!wChild(pPr, "numPr"));
      put(pPr, "pageBreakBefore", PPR_ORDER, null);
      setRunFormat(stylePart(s, "rPr"), spec.font, h.size, { b: h.bold, i: h.italic, caps: h.caps, black: true });
    });
  });
  const caption = ensure("caption", "Caption", (s) => {
    const pPr = stylePart(s, "pPr");
    put(pPr, "spacing", PPR_ORDER, { before: "60", after: "120", line: String(Math.round(spec.lineSpacing * 240)), lineRule: "auto" });
    put(pPr, "ind", PPR_ORDER, { left: "0", firstLine: "0" });
    put(pPr, "jc", PPR_ORDER, { val: "center" });
    setRunFormat(stylePart(s, "rPr"), spec.font, spec.size, { b: false, i: false, black: true });
  });
  return { heads, caption };
}

const STYLE_ORDER_LOCAL = [
  "name", "aliases", "basedOn", "next", "link", "autoRedefine", "hidden", "uiPriority", "semiHidden", "unhideWhenUsed",
  "qFormat", "locked", "pPr", "rPr", "tblPr", "trPr", "tcPr", "tblStylePr",
];

// ---------------- Đoạn văn ----------------

function hasPageBreak(p: El): boolean {
  return wAll(p, "br").some((b) => wAttr(b, "type") === "page");
}

function removePageBreaks(p: El) {
  for (const b of wAll(p, "br")) if (wAttr(b, "type") === "page") b.parentNode!.removeChild(b);
  const pPr = wChild(p, "pPr");
  if (pPr) put(pPr, "pageBreakBefore", PPR_ORDER, null);
}

function hasVisual(p: El): boolean {
  return wAll(p, "drawing").length + wAll(p, "pict").length + wAll(p, "object").length > 0;
}

/** Đoạn trống: không chữ, không hình, không công thức, không ngắt trang/ngắt phần. */
function isEmptyPara(p: El): boolean {
  if (paraText(p).trim()) return false;
  if (hasVisual(p) || hasPageBreak(p)) return false;
  if (p.getElementsByTagNameNS("http://schemas.openxmlformats.org/officeDocument/2006/math", "oMath").length) return false;
  if (wAll(p, "fldChar").length || wAll(p, "fldSimple").length) return false;
  const pPr = wChild(p, "pPr");
  return !(pPr && wChild(pPr, "sectPr"));
}

function isPageBreakOnly(p: El): boolean {
  return !paraText(p).trim() && !hasVisual(p) && hasPageBreak(p);
}

/** Bỏ khoảng trắng thừa trong đoạn. Trả về true nếu có thay đổi. */
function cleanSpaces(p: El): boolean {
  const texts: El[] = [];
  for (const r of runsOf(p)) for (const t of wKids(r, "t")) texts.push(t);
  let changed = false;
  let prevSpace = true; // đầu đoạn: bỏ khoảng trắng đầu
  for (const t of texts) {
    const old = t.textContent ?? "";
    const neu = collapseSpaces(old, prevSpace);
    if (neu.length) prevSpace = /[  ]$/.test(neu);
    if (neu !== old) {
      t.textContent = neu;
      changed = true;
    }
  }
  // khoảng trắng cuối đoạn
  for (let i = texts.length - 1; i >= 0; i--) {
    const old = texts[i].textContent ?? "";
    const neu = old.replace(/[  ]+$/, "");
    if (neu !== old) {
      texts[i].textContent = neu;
      changed = true;
    }
    if (neu.length) break;
  }
  for (const t of texts) {
    const v = t.textContent ?? "";
    if (/^\s|\s$/.test(v)) t.setAttribute("xml:space", "preserve");
  }
  return changed;
}

function formatRuns(p: El, font: string, size: number, extra?: Parameters<typeof setRunFormat>[3]) {
  for (const r of runsOf(p)) setRunFormat(prOf(r, "rPr"), font, size, extra);
  const pPr = prOf(p, "pPr");
  setRunFormat(prOf(pPr, "rPr"), font, size, extra);
}

function isList(p: El, styles: Map<string, StyleInfo>): boolean {
  const pPr = wChild(p, "pPr");
  if (!pPr) return false;
  if (wChild(pPr, "numPr")) return true;
  const sid = wAttr(wChild(pPr, "pStyle"), "val");
  return !!sid && (styles.get(sid)?.numbered || /list/.test(styleNameOf(styles, sid)));
}

function bodyPPr(p: El, spec: FormatSpec, list: boolean) {
  const pPr = prOf(p, "pPr");
  put(pPr, "spacing", PPR_ORDER, {
    before: "0", after: String(spec.spaceAfter * 20), line: String(Math.round(spec.lineSpacing * 240)), lineRule: "auto",
  });
  if (!list) {
    const ind = wChild(pPr, "ind");
    const left = ind ? wAttr(ind, "left") || wAttr(ind, "start") : "";
    const attrs: Record<string, string> = { firstLine: String(cmToTwip(spec.firstLine)) };
    if (left && Number(left) > 0) attrs.left = left;
    put(pPr, "ind", PPR_ORDER, attrs);
  }
  put(pPr, "jc", PPR_ORDER, { val: spec.align });
}

// ---------------- Bảng ----------------

function formatTable(tbl: El, spec: FormatSpec, styles: Map<string, StyleInfo>, report: DocxReport) {
  const tblPr = prOf(tbl, "tblPr");
  put(tblPr, "tblW", TBLPR_ORDER, { w: "5000", type: "pct" });
  put(tblPr, "jc", TBLPR_ORDER, { val: "center" });
  put(tblPr, "tblInd", TBLPR_ORDER, null);
  put(tblPr, "tblLayout", TBLPR_ORDER, null);
  const first = wChild(tbl, "tr");
  if (first) put(prOf(first, "trPr"), "tblHeader", TRPR_ORDER, {}); // lặp hàng tiêu đề khi sang trang
  for (const p of wAll(tbl, "p")) {
    if (hasAncestor(p, W, "txbxContent", tbl)) continue;
    if (cleanSpaces(p)) report.spacesFixed++;
    const pPr = prOf(p, "pPr");
    put(pPr, "spacing", PPR_ORDER, { before: "0", after: "0", line: "240", lineRule: "auto" });
    if (!isList(p, styles)) put(pPr, "ind", PPR_ORDER, null);
    formatRuns(p, spec.font, spec.tableSize);
  }
}

function headerCells(tbl: El): string[] {
  const tr = wChild(tbl, "tr");
  if (!tr) return [];
  return wKids(tr, "tc").map((tc) => wKids(tc, "p").map(paraText).join(" ").replace(/\s+/g, " ").trim());
}

// ---------------- Chương trình chính ----------------

function collectBlocks(container: El, out: El[]) {
  for (const c of kids(container)) {
    if (isW(c, "p") || isW(c, "tbl")) out.push(c);
    else if (isW(c, "sdt")) {
      const gallery = wAll(c, "docPartGallery").map((g) => wAttr(g, "val")).join(" ");
      const content = wChild(c, "sdtContent");
      if (/contents|bibliograph/i.test(gallery) || !content) out.push(c);
      else collectBlocks(content, out);
    } else if (isW(c, "customXml")) collectBlocks(c, out);
  }
}

function makeCaption(doc: Document, styleId: string, label: string, numStr: string, sep: string, name: string, highlight: boolean): El {
  const p = mk(doc, "p");
  const pPr = mk(doc, "pPr");
  p.appendChild(pPr);
  if (styleId) put(pPr, "pStyle", PPR_ORDER, { val: styleId });
  const r1 = mk(doc, "r");
  const rPr1 = mk(doc, "rPr");
  r1.appendChild(rPr1);
  put(rPr1, "b", RPR_ORDER, {});
  if (highlight) put(rPr1, "highlight", RPR_ORDER, { val: "yellow" });
  const t1 = mk(doc, "t");
  t1.textContent = `${label} ${numStr}${sep}`;
  r1.appendChild(t1);
  const r2 = mk(doc, "r");
  const rPr2 = mk(doc, "rPr");
  r2.appendChild(rPr2);
  if (highlight) put(rPr2, "highlight", RPR_ORDER, { val: "yellow" });
  const t2 = mk(doc, "t");
  t2.setAttribute("xml:space", "preserve");
  t2.textContent = " " + name;
  r2.appendChild(t2);
  p.appendChild(r1);
  p.appendChild(r2);
  return p;
}

function insertAfter(node: El, ref: El) {
  ref.parentNode!.insertBefore(node, ref.nextSibling);
}

/**
 * Trình bày lại file .docx theo quy định.
 * @param input nội dung file .docx
 */
export async function formatDocx(input: ArrayBuffer | Uint8Array, spec: FormatSpec): Promise<{ data: Uint8Array; report: DocxReport }> {
  if (input.byteLength > MAX_BYTES) throw new Error("File lớn hơn 20 MB.");
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(input);
  } catch {
    throw new Error("Không đọc được file. Hãy chọn đúng file Word .docx (không phải .doc cũ hay .pdf).");
  }
  const docFile = zip.file("word/document.xml");
  if (!docFile) throw new Error("File không phải văn bản Word .docx hợp lệ (thiếu word/document.xml).");
  const doc = parse(await docFile.async("string"));
  const body = wAll(doc, "body")[0];
  if (!body) throw new Error("Không tìm thấy nội dung văn bản trong file.");
  const stylesFile = zip.file("word/styles.xml");
  const stylesDoc = stylesFile ? parse(await stylesFile.async("string")) : null;
  const styles = readStyles(stylesDoc);

  const report: DocxReport = {
    paragraphs: 0, headings: { h1: 0, h2: 0, h3: 0 }, tables: 0, images: 0, spacesFixed: 0, emptyRemoved: 0,
    captionsAdded: [], captionsRenumbered: [], captionsMoved: 0,
    parts: { cover: 0, front: 0, content: 0, frontStart: "", contentStart: "" }, manual: [],
  };

  // ----- Thống kê và cảnh báo trước khi sửa -----
  const notFallback = (e: El) => !hasAncestor(e, MC, "Fallback");
  report.images = [...wAll(body, "drawing"), ...wAll(body, "pict"), ...wAll(body, "object")].filter(notFallback).length;
  const floating = wAll(body, "anchor", WP).filter(notFallback).length;
  const textBoxes = wAll(body, "txbxContent").filter(notFallback).length;
  const tracked = wAll(body, "ins").length + wAll(body, "del").length;
  const equations = wAll(body, "oMathPara", "http://schemas.openxmlformats.org/officeDocument/2006/math").length;
  let landscape = 0;
  let hadHeaderFooter = false;
  for (const s of wAll(body, "sectPr")) {
    if (wAttr(wChild(s, "pgSz"), "orient") === "landscape") landscape++;
    if (wKids(s, "headerReference").length || wKids(s, "footerReference").length) hadHeaderFooter = true;
  }

  // ----- Gom các khối (đoạn, bảng) theo thứ tự -----
  const els: El[] = [];
  collectBlocks(body, els);
  const tocStyle = (p: El) => {
    const sid = wAttr(wChild(wChild(p, "pPr") ?? mk(doc, "x"), "pStyle"), "val");
    return sid ? /^(toc|table of figures)/.test(styleNameOf(styles, sid)) : false;
  };
  const styleLv = (p: El): 1 | 2 | 3 | null => {
    const pPr = wChild(p, "pPr");
    if (!pPr) return null;
    const ol = wChild(pPr, "outlineLvl");
    if (ol) {
      const v = Number(wAttr(ol, "val"));
      if (v >= 0 && v <= 2) return (v + 1) as 1 | 2 | 3;
    }
    const sid = wAttr(wChild(pPr, "pStyle"), "val");
    return sid ? styleLevel(styles, sid) : null;
  };

  // Gộp "CHƯƠNG 1" + dòng tên chương ngay sau thành một tiêu đề (xuống dòng bằng ngắt dòng)
  for (let i = 0; i < els.length; i++) {
    const p = els[i];
    if (!isW(p, "p") || tocStyle(p)) continue;
    const text = paraText(p).trim();
    if (!/^CHƯƠNG\s+(\d{1,2}|[IVXLC]{1,6})\s*[:.]?$/iu.test(text)) continue;
    let j = i + 1;
    while (j < els.length && isW(els[j], "p") && isEmptyPara(els[j])) j++;
    const next = els[j];
    if (!next || !isW(next, "p") || next.parentNode !== p.parentNode) continue;
    const nt = paraText(next).trim();
    if (!nt || nt.length > 150 || chapterNumber(nt) !== null || captionInfo(nt) || hasVisual(next) || isFrontTitle(nt) || isBackTitle(nt)) continue;
    const br = mk(doc, "r");
    br.appendChild(mk(doc, "br"));
    p.appendChild(br);
    for (const c of kids(next)) if (!isW(c, "pPr")) p.appendChild(c);
    for (let k = i + 1; k <= j; k++) els[k].parentNode!.removeChild(els[k]);
    els.splice(i + 1, j - i);
  }

  // ----- Chia 3 phần: bìa / phần đầu / nội dung -----
  const n = els.length;
  const textOf = els.map((e) => (isW(e, "p") && !tocStyle(e) ? paraText(e).trim() : ""));
  let contentStart = textOf.findIndex((t) => t && chapterNumber(t) !== null && headingLevelFromText(t) === 1);
  if (contentStart < 0) {
    contentStart = els.findIndex((e, i) => isW(e, "p") && styleLv(e) === 1 && textOf[i] && !isFrontTitle(textOf[i]));
  }
  let frontStart = -1;
  const searchEnd = contentStart < 0 ? n : contentStart;
  frontStart = textOf.findIndex((t, i) => i < searchEnd && !!t && isFrontTitle(t));
  if (frontStart < 0) {
    for (let i = 0; i < searchEnd; i++) {
      const e = els[i];
      if (!isW(e, "p")) continue;
      const pPr = wChild(e, "pPr");
      if (i > 0 && pPr && wChild(pPr, "pageBreakBefore")) { frontStart = i; break; }
      if (hasPageBreak(e) || (pPr && wChild(pPr, "sectPr"))) { frontStart = i + 1; break; }
    }
  }
  if (contentStart < 0) {
    contentStart = frontStart >= 0 ? frontStart : 0;
    report.manual.push("Không tìm thấy dòng \"CHƯƠNG 1\": phần sau trang bìa được đánh số trang 1, 2, 3… Hãy kiểm tra chỗ bắt đầu đánh số.");
  }
  if (frontStart < 0 || frontStart > contentStart) frontStart = contentStart;
  if (frontStart === 0 && contentStart > 0) report.manual.push("Không nhận ra trang bìa: phần trước Chương 1 được đánh số La Mã.");
  if (contentStart === 0) report.manual.push("Không nhận ra trang bìa và phần đầu: toàn bộ file được đánh số 1, 2, 3…");

  const blocks: Block[] = els.map((el, i) => {
    const part: Part = i < frontStart ? "cover" : i < contentStart ? "front" : "content";
    const b: Block = { el, kind: isW(el, "p") ? "p" : isW(el, "tbl") ? "tbl" : "other", part, level: null, caption: null, figure: false };
    if (b.kind !== "p" || part === "cover" || tocStyle(el)) return b;
    const t = textOf[i];
    const byStyle = styleLv(el);
    const byText = t ? headingLevelFromText(t) : null;
    if (part === "front") b.level = byStyle ?? (t && (isFrontTitle(t) || isBackTitle(t)) ? 1 : null);
    else b.level = byStyle ?? byText;
    if (!b.level && part === "content" && t) {
      const c = captionInfo(t);
      const sid = wAttr(wChild(wChild(el, "pPr") ?? mk(doc, "x"), "pStyle"), "val");
      if (c && (styleNameOf(styles, sid) === "caption" || c.hasSep || /^\p{Lu}/u.test(c.rest))) b.caption = c;
    }
    b.figure = !b.level && !b.caption && hasVisual(el) && t.length === 0;
    return b;
  });
  report.parts = {
    cover: frontStart,
    front: contentStart - frontStart,
    content: n - contentStart,
    frontStart: frontStart < contentStart ? textOf.slice(frontStart, contentStart).find(Boolean) ?? "" : "",
    contentStart: textOf.slice(contentStart).find(Boolean) ?? "",
  };

  // ----- Khoảng trắng thừa, dòng trống liên tiếp -----
  let prevEmpty = false;
  for (const b of blocks) {
    if (b.part === "cover") continue;
    if (b.kind !== "p") { prevEmpty = false; continue; }
    if (cleanSpaces(b.el)) report.spacesFixed++;
    const empty = !b.level && !b.caption && isEmptyPara(b.el);
    if (empty && prevEmpty) {
      b.el.parentNode!.removeChild(b.el);
      b.removed = true;
      report.emptyRemoved++;
    }
    prevEmpty = empty;
  }
  let live = blocks.filter((b) => !b.removed);

  // ----- Tên bảng / hình -----
  const heads = stylesDoc ? fixStyles(stylesDoc, spec) : null;
  const capStyle = heads?.caption.id ?? "";
  const isEmptyBlock = (b: Block) => b.kind === "p" && !b.level && !b.caption && !b.figure && isEmptyPara(b.el);
  const neighbor = (idx: number, dir: 1 | -1) => {
    for (let k = idx + dir; k >= 0 && k < live.length; k += dir) {
      if (live[k].part !== live[idx].part) return null;
      if (!isEmptyBlock(live[k])) return live[k];
    }
    return null;
  };
  const added = new Set<El>();
  let chapter = 0;
  let section = "";
  for (let i = 0; i < live.length; i++) {
    const b = live[i];
    if (b.part !== "content") continue;
    if (b.level) {
      const t = paraText(b.el).trim();
      if (b.level === 1) chapter = chapterNumber(t) ?? (isBackTitle(t) ? 0 : chapter);
      section = t;
      continue;
    }
    if (b.kind === "tbl" || b.figure) {
      const kind = b.kind === "tbl" ? "table" : "figure";
      const before = neighbor(i, -1);
      const after = neighbor(i, 1);
      const want = kind === "table" ? before : after; // bảng: tên ở trên; hình: tên ở dưới
      const other = kind === "table" ? after : before;
      if (want?.caption?.kind === kind) continue;
      if (other?.caption?.kind === kind && !added.has(other.el)) {
        // tên đặt sai chỗ: chuyển lên trên bảng / xuống dưới hình
        if (kind === "table") b.el.parentNode!.insertBefore(other.el, b.el);
        else insertAfter(other.el, b.el);
        report.captionsMoved++;
        added.add(other.el);
        // đổi chỗ trong mảng cho khớp thứ tự mới
        const oi = live.indexOf(other);
        live.splice(oi, 1);
        const bi = live.indexOf(b);
        live.splice(kind === "table" ? bi : bi + 1, 0, other);
        if (kind === "table") i++;
        continue;
      }
      const name = kind === "table" ? autoTableName(section, headerCells(b.el)) : autoFigureName(section);
      const label = kind === "table" ? "Bảng" : "Hình";
      const p = makeCaption(doc, capStyle, label, "0", spec.captionSep, name, true);
      const nb: Block = { el: p, kind: "p", part: "content", level: null, caption: { kind, hasSep: true, label, rest: name }, figure: false };
      added.add(p);
      if (kind === "table") {
        b.el.parentNode!.insertBefore(p, b.el);
        live.splice(i, 0, nb);
        i++;
      } else {
        insertAfter(p, b.el);
        live.splice(i + 1, 0, nb);
      }
      blocks.push(nb);
      (nb as Block & { auto?: boolean }).auto = true;
    }
  }

  // Đánh số lại tên bảng/hình theo chương: "Bảng 2.1: ..."
  chapter = 0;
  const counters = new Map<string, number>();
  for (const b of live) {
    if (b.part !== "content") continue;
    if (b.level === 1) {
      const t = paraText(b.el).trim();
      const c = chapterNumber(t);
      if (c !== null || isBackTitle(t)) {
        chapter = c ?? 0;
        counters.clear();
      }
      continue;
    }
    if (!b.caption) continue;
    const cnt = (counters.get(b.caption.label) ?? 0) + 1;
    counters.set(b.caption.label, cnt);
    const numStr = captionNumber(chapter, cnt);
    const old = paraText(b.el).trim();
    const auto = (b as Block & { auto?: boolean }).auto;
    const target = `${b.caption.label} ${numStr}${spec.captionSep} ${b.caption.rest}`.trim();
    if (auto) {
      const fresh = makeCaption(doc, capStyle, b.caption.label, numStr, spec.captionSep, b.caption.rest, true);
      b.el.parentNode!.replaceChild(fresh, b.el);
      b.el = fresh;
      report.captionsAdded.push(target);
    } else if (old !== target) {
      const fresh = makeCaption(doc, capStyle, b.caption.label, numStr, spec.captionSep, b.caption.rest, false);
      // giữ thuộc tính đoạn cũ (bookmark...) bằng cách chỉ thay phần chữ
      for (const c of kids(b.el)) if (!isW(c, "pPr")) b.el.removeChild(c);
      for (const c of kids(fresh)) if (!isW(c, "pPr")) b.el.appendChild(c);
      if (capStyle) put(prOf(b.el, "pPr"), "pStyle", PPR_ORDER, { val: capStyle });
      const oldNum = /^\S+(?:\s+đồ)?\s+\d+(?:[.\-]\d+)*/u.exec(old)?.[0] ?? old.slice(0, 20);
      const newNum = `${b.caption.label} ${numStr}`;
      if (oldNum !== newNum) report.captionsRenumbered.push({ from: oldNum, to: newNum });
    }
  }

  // ----- Ngắt trang trước chương, bỏ ngắt trang thủ công thừa -----
  for (let i = 0; i < live.length; i++) {
    const b = live[i];
    if (b.level !== 1 || b.part === "cover" || b.removed) continue;
    const firstOfPart = !live.slice(0, i).some((x) => x.part === b.part && !x.removed);
    if (!spec.chapterNewPage) continue;
    if (firstOfPart) continue;
    let j = i - 1;
    while (j >= 0 && live[j].part === b.part && live[j].kind === "p" && !live[j].level && !live[j].caption && !live[j].figure &&
      (isEmptyPara(live[j].el) || isPageBreakOnly(live[j].el))) {
      live[j].el.parentNode!.removeChild(live[j].el);
      live[j].removed = true;
      report.emptyRemoved++;
      j--;
    }
    if (j >= 0 && live[j].kind === "p" && !live[j].removed) removePageBreaks(live[j].el);
  }
  live = live.filter((b) => !b.removed);

  // ----- Định dạng từng khối -----
  for (const b of live) {
    if (b.part === "cover") continue;
    if (b.kind === "tbl") {
      report.tables++;
      formatTable(b.el, spec, styles, report);
      continue;
    }
    if (b.kind !== "p" || tocStyle(b.el)) continue;
    const p = b.el;
    const pPr = prOf(p, "pPr");
    report.paragraphs++;
    if (b.level) {
      const h = [spec.h1, spec.h2, spec.h3][b.level - 1];
      report.headings[(["h1", "h2", "h3"] as const)[b.level - 1]]++;
      const hs = heads?.heads[b.level - 1];
      const numberedNow = !!wChild(pPr, "numPr");
      const curStyle = wAttr(wChild(pPr, "pStyle"), "val");
      // Gán style Heading để Word tạo Mục lục tự động (trừ khi style đó tự đánh số, tránh số bị lặp)
      if (hs && (!hs.numbered || curStyle === hs.id)) put(pPr, "pStyle", PPR_ORDER, { val: hs.id });
      headingPPr(pPr, h, b.level, spec, numberedNow);
      const firstOfPart = live.find((x) => x.part === b.part) === b;
      put(pPr, "pageBreakBefore", PPR_ORDER, b.level === 1 && spec.chapterNewPage && !firstOfPart ? {} : null);
      formatRuns(p, spec.font, h.size, { b: h.bold, i: h.italic, caps: h.caps, black: true });
    } else if (b.caption) {
      if (capStyle) put(pPr, "pStyle", PPR_ORDER, { val: capStyle });
      put(pPr, "keepNext", PPR_ORDER, b.caption.kind === "table" ? {} : null);
      put(pPr, "spacing", PPR_ORDER, { before: "60", after: "120", line: String(Math.round(spec.lineSpacing * 240)), lineRule: "auto" });
      put(pPr, "ind", PPR_ORDER, { left: "0", firstLine: "0" });
      put(pPr, "jc", PPR_ORDER, { val: "center" });
      formatRuns(p, spec.font, spec.size, { black: true });
    } else if (b.figure) {
      put(pPr, "keepNext", PPR_ORDER, {});
      put(pPr, "spacing", PPR_ORDER, { before: "120", after: "60", line: "240", lineRule: "auto" });
      put(pPr, "ind", PPR_ORDER, { left: "0", firstLine: "0" });
      put(pPr, "jc", PPR_ORDER, { val: "center" });
    } else {
      bodyPPr(p, spec, isList(p, styles));
      formatRuns(p, spec.font, spec.size);
    }
  }

  // ----- Ngắt phần (section break) và số trang -----
  for (const s of wAll(body, "sectPr")) s.parentNode!.removeChild(s);
  const footerId = await addFooter(zip, spec);
  const makeSect = (fmt: "" | "decimal" | "lowerRoman" | "upperRoman"): El => {
    const s = mk(doc, "sectPr");
    if (fmt) {
      const ref = put(s, "footerReference", SECT_ORDER, { type: "default" })!;
      ref.setAttributeNS(R, "r:id", footerId);
    }
    put(s, "type", SECT_ORDER, { val: "nextPage" });
    put(s, "pgSz", SECT_ORDER, { w: "11906", h: "16838" });
    put(s, "pgMar", SECT_ORDER, {
      top: String(cmToTwip(spec.marginTop)), right: String(cmToTwip(spec.marginRight)),
      bottom: String(cmToTwip(spec.marginBottom)), left: String(cmToTwip(spec.marginLeft)),
      header: "709", footer: "709", gutter: "0",
    });
    if (fmt) put(s, "pgNumType", SECT_ORDER, { fmt, start: "1" });
    put(s, "cols", SECT_ORDER, { space: "708" });
    put(s, "docGrid", SECT_ORDER, { linePitch: "360" });
    return s;
  };
  const endOfPart = (part: Part, fmt: "" | "lowerRoman" | "upperRoman") => {
    const inPart = live.filter((b) => b.part === part);
    const last = inPart[inPart.length - 1];
    if (!last) return;
    let p = last.el;
    if (!isW(p, "p")) {
      p = mk(doc, "p");
      insertAfter(p, last.el);
    } else {
      removePageBreaks(p);
    }
    put(prOf(p, "pPr"), "sectPr", PPR_ORDER, null);
    prOf(p, "pPr").appendChild(makeSect(fmt));
    // phần sau bắt đầu trang mới nhờ ngắt phần, không cần ngắt trang ở đoạn đầu
    const nextFirst = live.find((b) => b.part !== part && live.indexOf(b) > live.indexOf(last));
    if (nextFirst?.kind === "p") removePageBreaksStart(nextFirst.el);
  };
  endOfPart("cover", "");
  endOfPart("front", spec.frontRoman);
  body.appendChild(makeSect("decimal"));

  // ----- numbering.xml, settings.xml -----
  const numFile = zip.file("word/numbering.xml");
  if (numFile) {
    const nd = parse(await numFile.async("string"));
    for (const lvl of wAll(nd, "lvl")) {
      const rPr = wChild(lvl, "rPr");
      const f = rPr ? wChild(rPr, "rFonts") : null;
      if (f && !SYMBOL_FONTS.test(wAttr(f, "ascii") + wAttr(f, "hAnsi"))) put(rPr!, "rFonts", RPR_ORDER, fontAttrs(spec.font));
    }
    zip.file("word/numbering.xml", serialize(nd));
  }
  const setFile = zip.file("word/settings.xml");
  if (setFile) {
    const sd = parse(await setFile.async("string"));
    for (const e of wAll(sd, "evenAndOddHeaders")) e.parentNode!.removeChild(e);
    zip.file("word/settings.xml", serialize(sd));
  }
  if (stylesDoc) zip.file("word/styles.xml", serialize(stylesDoc));
  zip.file("word/document.xml", serialize(doc));

  // ----- Việc cần sửa tay -----
  const m = report.manual;
  if (report.captionsAdded.length) m.push(`${report.captionsAdded.length} tên bảng/hình được tự đặt và TÔ VÀNG: đọc lại, sửa tên cho đúng rồi bỏ tô vàng (Home > Text Highlight Color > No Color).`);
  if (report.captionsRenumbered.length) m.push(`${report.captionsRenumbered.length} tên bảng/hình được đánh số lại theo chương: kiểm tra những câu trong bài có nhắc tới số bảng/hình cũ.`);
  if (tracked) m.push("File còn chế độ theo dõi thay đổi (Track Changes): vào Review > Accept > Accept All Changes rồi chạy lại.");
  if (textBoxes) m.push(`${textBoxes} hộp văn bản (Text Box) không được chỉnh: kiểm tra font và cỡ chữ bên trong.`);
  if (floating) m.push(`${floating} hình đặt nổi trên chữ (không nằm cùng dòng): kiểm tra vị trí và tự thêm tên hình nếu thiếu.`);
  if (equations) m.push(`${equations} công thức (Equation) được giữ nguyên.`);
  if (landscape) m.push(`${landscape} phần trang ngang đã chuyển thành trang dọc: nếu cần trang ngang cho bảng lớn, chèn lại Section Break và đổi Orientation.`);
  if (hadHeaderFooter) m.push("Đầu trang/chân trang cũ đã được thay bằng số trang mới.");
  const hasToc = els.some((e) => isW(e, "sdt")) || wAll(body, "instrText").some((x) => /\bTOC\b/.test(x.textContent ?? ""));
  m.push(hasToc
    ? "Cập nhật Mục lục: bấm chuột phải vào mục lục > Update Field > Update entire table."
    : "Chưa có mục lục tự động: đặt con trỏ ở trang Mục lục, vào References > Table of Contents để Word tự tạo.");
  if (frontStart > 0) m.push("Trang bìa được giữ nguyên, chỉ đổi khổ giấy và lề: kiểm tra lại bố cục trang bìa.");

  const data = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  return { data, report };
}

function removePageBreaksStart(p: El) {
  const pPr = wChild(p, "pPr");
  if (pPr) put(pPr, "pageBreakBefore", PPR_ORDER, null);
  // ngắt trang ở đầu đoạn (trước chữ) cũng bỏ
  for (const r of runsOf(p)) {
    const brs = wKids(r, "br").filter((b) => wAttr(b, "type") === "page");
    if (!brs.length && paraTextRun(r)) break;
    for (const b of brs) r.removeChild(b);
    if (paraTextRun(r)) break;
  }
}

function paraTextRun(r: El): string {
  return wKids(r, "t").map((t) => t.textContent ?? "").join("");
}

/** Thêm phần chân trang có số trang ở giữa (hoặc bên phải). Trả về mã quan hệ r:id. */
async function addFooter(zip: JSZip, spec: FormatSpec): Promise<string> {
  let i = 1;
  while (zip.file(`word/footer${i}.xml`)) i++;
  const name = `footer${i}.xml`;
  const f = escapeXml(spec.font);
  const sz = Math.round(spec.size * 2);
  const rpr = `<w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr>`;
  zip.file(
    `word/${name}`,
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
      `<w:ftr xmlns:w="${W}" xmlns:r="${R}"><w:p><w:pPr><w:jc w:val="${spec.pageNumberAlign}"/>${rpr}</w:pPr>` +
      `<w:r>${rpr}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${rpr}<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>` +
      `<w:r>${rpr}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${rpr}<w:t>1</w:t></w:r><w:r>${rpr}<w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`,
  );
  // Quan hệ trong document.xml.rels
  const relPath = "word/_rels/document.xml.rels";
  const relFile = zip.file(relPath);
  const rd = parse(relFile ? await relFile.async("string") : `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${PKG_REL}"/>`);
  const ids = new Set(Array.from(rd.getElementsByTagName("Relationship") as unknown as ArrayLike<El>).map((r) => r.getAttribute("Id")));
  let id = "rIdAllStackFooter";
  for (let k = 2; ids.has(id); k++) id = `rIdAllStackFooter${k}`;
  const rel = rd.createElementNS(PKG_REL, "Relationship");
  rel.setAttribute("Id", id);
  rel.setAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer");
  rel.setAttribute("Target", name);
  rd.documentElement!.appendChild(rel);
  zip.file(relPath, serialize(rd));
  // Khai báo loại nội dung
  const ctFile = zip.file("[Content_Types].xml");
  if (ctFile) {
    const cd = parse(await ctFile.async("string"));
    const o = cd.createElementNS(CT, "Override");
    o.setAttribute("PartName", `/word/${name}`);
    o.setAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml");
    cd.documentElement!.appendChild(o);
    zip.file("[Content_Types].xml", serialize(cd));
  }
  return id;
}

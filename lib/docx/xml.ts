// Hàm nhỏ làm việc với XML của Word (OOXML). Dùng @xmldom/xmldom để chạy được cả trên trình duyệt và trong test.

export const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";
export const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
export const PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
export const CT = "http://schemas.openxmlformats.org/package/2006/content-types";

export type El = Element;

// Thứ tự phần tử con bắt buộc theo chuẩn: sai thứ tự Word sẽ báo file lỗi.
export const PPR_ORDER = [
  "pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr", "widowControl", "numPr", "suppressLineNumbers",
  "pBdr", "shd", "tabs", "suppressAutoHyphens", "kinsoku", "wordWrap", "overflowPunct", "topLinePunct", "autoSpaceDE",
  "autoSpaceDN", "bidi", "adjustRightInd", "snapToGrid", "spacing", "ind", "contextualSpacing", "mirrorIndents",
  "suppressOverlap", "jc", "textDirection", "textAlignment", "textboxTightWrap", "outlineLvl", "divId", "cnfStyle",
  "rPr", "sectPr", "pPrChange",
];
export const RPR_ORDER = [
  "rStyle", "rFonts", "b", "bCs", "i", "iCs", "caps", "smallCaps", "strike", "dstrike", "outline", "shadow", "emboss",
  "imprint", "noProof", "snapToGrid", "vanish", "webHidden", "color", "spacing", "w", "kern", "position", "sz", "szCs",
  "highlight", "u", "effect", "bdr", "shd", "fitText", "vertAlign", "rtl", "cs", "em", "lang", "eastAsianLayout",
  "specVanish", "oMath", "rPrChange",
];
export const SECT_ORDER = [
  "headerReference", "footerReference", "footnotePr", "endnotePr", "type", "pgSz", "pgMar", "paperSrc", "pgBorders",
  "lnNumType", "pgNumType", "cols", "formProt", "vAlign", "noEndnote", "titlePg", "textDirection", "bidi", "rtlGutter",
  "docGrid", "printerSettings", "sectPrChange",
];
export const TBLPR_ORDER = [
  "tblStyle", "tblpPr", "tblOverlap", "bidiVisual", "tblStyleRowBandSize", "tblStyleColBandSize", "tblW", "jc",
  "tblCellSpacing", "tblInd", "tblBorders", "shd", "tblLayout", "tblCellMar", "tblLook", "tblCaption", "tblDescription",
  "tblPrChange",
];
export const TRPR_ORDER = [
  "cnfStyle", "divId", "gridBefore", "gridAfter", "wBefore", "wAfter", "cantSplit", "trHeight", "tblHeader",
  "tblCellSpacing", "jc", "hidden", "ins", "del", "trPrChange",
];
export const STYLE_ORDER = [
  "name", "aliases", "basedOn", "next", "link", "autoRedefine", "hidden", "uiPriority", "semiHidden", "unhideWhenUsed",
  "qFormat", "locked", "personal", "personalCompose", "personalReply", "rsid", "pPr", "rPr", "tblPr", "trPr", "tcPr",
  "tblStylePr",
];

export function isW(n: Node | null | undefined, name: string): n is El {
  return !!n && n.nodeType === 1 && (n as El).namespaceURI === W && (n as El).localName === name;
}

export function kids(el: El): El[] {
  const r: El[] = [];
  for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) r.push(c as El);
  return r;
}

export function wKids(el: El, name: string): El[] {
  return kids(el).filter((c) => isW(c, name));
}

export function wChild(el: El, name: string): El | null {
  return wKids(el, name)[0] ?? null;
}

export function wAll(el: El | Document, name: string, ns = W): El[] {
  return Array.from(el.getElementsByTagNameNS(ns, name) as unknown as ArrayLike<El>);
}

export function wAttr(el: El | null, name: string): string {
  if (!el) return "";
  return el.getAttributeNS(W, name) || el.getAttribute("w:" + name) || "";
}

export function setW(el: El, name: string, val: string): void {
  el.setAttributeNS(W, "w:" + name, val);
}

export function mk(doc: Document, name: string, attrs: Record<string, string> = {}): El {
  const e = doc.createElementNS(W, "w:" + name);
  for (const [k, v] of Object.entries(attrs)) setW(e, k, v);
  return e;
}

/** Đặt (thay) phần tử con theo đúng thứ tự chuẩn. attrs = null nghĩa là xóa. */
export function put(pr: El, name: string, order: string[], attrs: Record<string, string> | null): El | null {
  for (const old of wKids(pr, name)) pr.removeChild(old);
  if (attrs === null) return null;
  const e = mk(pr.ownerDocument!, name, attrs);
  const idx = order.indexOf(name);
  let ref: Node | null = null;
  for (const c of kids(pr)) {
    const i = c.namespaceURI === W ? order.indexOf(c.localName!) : -1;
    if (i > idx) {
      ref = c;
      break;
    }
  }
  pr.insertBefore(e, ref);
  return e;
}

/** Lấy (hoặc tạo) phần tử thuộc tính nằm đầu: w:pPr trong w:p, w:rPr trong w:r, w:trPr trong w:tr... */
export function prOf(el: El, name: string): El {
  let x = wChild(el, name);
  if (!x) {
    x = mk(el.ownerDocument!, name);
    let ref = el.firstChild;
    // w:tr có thể bắt đầu bằng w:tblPrEx trước w:trPr
    while (ref && ref.nodeType === 1 && isW(ref, "tblPrEx")) ref = ref.nextSibling;
    el.insertBefore(x, ref);
  }
  return x;
}

/** Phần tử con của style theo thứ tự chuẩn (pPr/rPr trong w:style). */
export function stylePart(style: El, name: string): El {
  let x = wChild(style, name);
  if (!x) x = put(style, name, STYLE_ORDER, {})!;
  return x;
}

export function hasAncestor(el: Node, ns: string, local: string, stop?: Node): boolean {
  for (let p = el.parentNode; p && p !== stop; p = p.parentNode) {
    if (p.nodeType === 1 && (p as El).namespaceURI === ns && (p as El).localName === local) return true;
  }
  return false;
}

const SKIP_RUN = new Set(["drawing", "pict", "object", "txbxContent", "del", "moveFrom", "AlternateContent", "pPr", "rPr"]);

/** Các run chữ của đoạn (bỏ qua hình, hộp văn bản, chữ đã xóa khi theo dõi thay đổi). */
export function runsOf(p: El, out: El[] = []): El[] {
  for (const c of kids(p)) {
    if (SKIP_RUN.has(c.localName!)) continue;
    if (isW(c, "r")) out.push(c);
    else runsOf(c, out);
  }
  return out;
}

export function runText(r: El): string {
  let s = "";
  for (const c of kids(r)) {
    if (isW(c, "t")) s += c.textContent ?? "";
    else if (isW(c, "tab")) s += "\t";
    else if ((isW(c, "br") && wAttr(c, "type") !== "page") || isW(c, "cr")) s += "\n";
  }
  return s;
}

export function paraText(p: El): string {
  return runsOf(p).map(runText).join("");
}

export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

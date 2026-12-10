// Thử phần trình bày tiểu luận (.docx). Chạy: npm test
// File mẫu trong tests/fixtures/ được tạo bằng tests/fixtures/tao-file-mau.py
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { formatDocx } from "../lib/docx/format.ts";
import { DEFAULT_SPEC, normalizeSpec, cmToTwip } from "../lib/docx/spec.ts";
import {
  autoTableName, captionInfo, chapterNumber, headingLevelFromStyle, headingLevelFromText, isBackTitle, isFrontTitle,
  stripHeadingNumber, collapseSpaces,
} from "../lib/docx/detect.ts";
import { W, paraText, wAll, wAttr, wChild } from "../lib/docx/xml.ts";

const fixture = (n: string) => readFileSync(new URL("./fixtures/" + n, import.meta.url));

async function open(data: Uint8Array) {
  const zip = await JSZip.loadAsync(data);
  const xml = await zip.file("word/document.xml")!.async("string");
  const doc = new DOMParser().parseFromString(xml, "application/xml") as unknown as Document;
  return { zip, doc };
}

test("nhận diện chương, mục, tiểu mục theo chữ", () => {
  assert.equal(chapterNumber("CHƯƠNG 2: CƠ SỞ LÝ LUẬN"), 2);
  assert.equal(chapterNumber("Chương III. Kết quả"), 3);
  assert.equal(chapterNumber("Chương trình học"), null);
  assert.equal(headingLevelFromText("1.1 Giới thiệu"), 2);
  assert.equal(headingLevelFromText("2.3.1. Khái niệm"), 3);
  assert.equal(headingLevelFromText("1.5 triệu đồng là chi phí dự kiến"), null);
  assert.equal(headingLevelFromText("1.1 Giới thiệu ........ 5"), null); // dòng mục lục
  assert.equal(headingLevelFromStyle("Heading2", "heading 2"), 2);
  assert.equal(headingLevelFromStyle("u1", "heading 1"), 1);
  assert.equal(headingLevelFromStyle("Normal", "Normal"), null);
});

test("phần đầu, phần cuối", () => {
  assert.ok(isFrontTitle("LỜI CẢM ƠN"));
  assert.ok(isFrontTitle("Danh mục bảng"));
  assert.ok(!isFrontTitle("Mục lục được cập nhật sau."));
  assert.ok(isBackTitle("TÀI LIỆU THAM KHẢO"));
  assert.ok(isBackTitle("PHỤ LỤC 1"));
  assert.ok(!isBackTitle("Kết luận ngắn."));
  assert.ok(!isBackTitle("KẾT LUẬN CHƯƠNG 1"));
});

test("tên bảng/hình", () => {
  assert.deepEqual(captionInfo("Bảng 1. Số liệu"), { kind: "table", hasSep: true, label: "Bảng", rest: "Số liệu" });
  assert.equal(captionInfo("Hình 2.3 - Sơ đồ")?.kind, "figure");
  assert.equal(captionInfo("Biểu đồ 1: Doanh thu")?.label, "Biểu đồ");
  assert.equal(captionInfo("Bảng 2.1 cho thấy")?.hasSep, false);
  assert.equal(stripHeadingNumber("1.2. Thực trạng"), "Thực trạng");
  assert.equal(autoTableName("1.1.1 KHÁI NIỆM", ["STT", "Họ tên", ""]), "Khái niệm (STT, Họ tên)");
  assert.equal(collapseSpaces("a   b  ", false), "a b ");
  assert.equal(collapseSpaces("  x", true), "x");
});

test("quy định: dữ liệu sai thì lấy mặc định", () => {
  const s = normalizeSpec({ marginLeft: "3,5", size: 999, font: "  ", h1: { size: 16, align: "xx" }, captionSep: "!!" });
  assert.equal(s.marginLeft, 3.5);
  assert.equal(s.size, 30);
  assert.equal(s.font, "Times New Roman");
  assert.equal(s.h1.size, 16);
  assert.equal(s.h1.align, "center");
  assert.equal(s.captionSep, ":");
  assert.deepEqual(normalizeSpec(null), DEFAULT_SPEC);
  assert.equal(cmToTwip(3), 1701);
});

test("file lộn xộn: lề, font, 3 phần số trang, tên bảng/hình tô vàng", async () => {
  const { data, report } = await formatDocx(fixture("lon-xon.docx"), DEFAULT_SPEC);
  const { zip, doc } = await open(data);

  // 3 phần: bìa (không số), phần đầu (i, ii), nội dung (1, 2, 3)
  const sects = wAll(doc, "sectPr");
  assert.equal(sects.length, 3);
  assert.equal(wChild(sects[0], "footerReference"), null);
  assert.equal(wAttr(wChild(sects[1], "pgNumType"), "fmt"), "lowerRoman");
  assert.equal(wAttr(wChild(sects[2], "pgNumType"), "fmt"), "decimal");
  assert.equal(wAttr(wChild(sects[2], "pgNumType"), "start"), "1");
  for (const s of sects) {
    assert.equal(wAttr(wChild(s, "pgMar"), "left"), "1701");
    assert.equal(wAttr(wChild(s, "pgSz"), "w"), "11906");
  }
  assert.equal(report.parts.frontStart, "LỜI CẢM ƠN");
  assert.match(report.parts.contentStart, /^CHƯƠNG 1\nTỔNG QUAN$/);

  // chân trang có số trang
  const footer = Object.keys(zip.files).find((f) => /^word\/footer\d+\.xml$/.test(f))!;
  assert.match(await zip.file(footer)!.async("string"), /PAGE/);
  assert.match(await zip.file("[Content_Types].xml")!.async("string"), new RegExp(footer.replace("word/", "/word/")));

  const paras = wAll(doc, "p");
  const texts = paras.map(paraText);
  // đoạn thân bài: Times New Roman 13, giãn 1,5, căn đều, thụt 1 cm
  const body = paras[texts.indexOf("Đây là đoạn văn có nhiều khoảng trắng thừa.")];
  assert.ok(body, "khoảng trắng thừa đã được gộp");
  const pPr = wChild(body, "pPr")!;
  assert.equal(wAttr(wChild(pPr, "spacing"), "line"), "360");
  assert.equal(wAttr(wChild(pPr, "jc"), "val"), "both");
  assert.equal(wAttr(wChild(pPr, "ind"), "firstLine"), "567");
  const rPr = wChild(wAll(body, "r")[0], "rPr")!;
  assert.equal(wAttr(wChild(rPr, "rFonts"), "ascii"), "Times New Roman");
  assert.equal(wAttr(wChild(rPr, "sz"), "val"), "26");

  // dòng trống liên tiếp chỉ còn 1
  const i = texts.indexOf("Đoạn sau ba dòng trống.");
  assert.equal(texts[i - 1], "");
  assert.notEqual(texts[i - 2], "");

  // tên bảng/hình
  assert.deepEqual(report.captionsAdded, ["Bảng 1.1: Khái niệm (STT, Họ tên, Điểm)", "Hình 1.1: Phương pháp"]);
  const auto = paras[texts.indexOf("Bảng 1.1: Khái niệm (STT, Họ tên, Điểm)")];
  assert.equal(wAttr(wAll(auto, "highlight")[0], "val"), "yellow");
  assert.equal((auto.nextSibling as Element).localName, "tbl", "tên bảng nằm trên bảng");
  // tên bảng đặt sai chỗ (dưới bảng) được chuyển lên trên và đánh số theo chương
  const moved = paras[texts.indexOf("Bảng 2.1: Số liệu khảo sát")];
  assert.ok(moved);
  assert.equal((moved.nextSibling as Element).localName, "tbl");
  assert.equal(wAll(moved, "highlight").length, 0, "tên có sẵn không tô vàng");
  assert.deepEqual(report.captionsRenumbered, [{ from: "Bảng 1", to: "Bảng 2.1" }]);
  // câu văn "Bảng 2.1 cho thấy..." không bị coi là tên bảng
  assert.ok(texts.includes("Bảng 2.1 cho thấy kết quả tăng mạnh"));

  // bảng rộng 100%
  for (const t of wAll(doc, "tbl")) assert.equal(wAttr(wChild(wChild(t, "tblPr")!, "tblW"), "type"), "pct");
  assert.equal(report.tables, 2);
  assert.equal(report.images, 1);
  assert.deepEqual(report.headings, { h1: 5, h2: 2, h3: 1 });
  // chương mới sang trang, chương đầu không (đã có ngắt phần)
  const ch2 = paras[texts.indexOf("CHƯƠNG 2: KẾT QUẢ")];
  assert.ok(wChild(wChild(ch2, "pPr")!, "pageBreakBefore"));

  // styles.xml: Heading 1 màu đen, đúng font
  const styles = await zip.file("word/styles.xml")!.async("string");
  assert.match(styles, /w:styleId="Heading1"/);
  assert.ok(!/asciiTheme/.test(styles.split("docDefaults")[1] ?? ""), "bỏ font theo theme");
});

test("file dùng style Heading, không có bìa: một phần số Ả Rập", async () => {
  const { data, report } = await formatDocx(fixture("tieu-de-style.docx"), DEFAULT_SPEC);
  const { doc } = await open(data);
  assert.equal(wAll(doc, "sectPr").length, 1);
  assert.deepEqual(report.headings, { h1: 2, h2: 1, h3: 0 });
  assert.equal(report.parts.cover, 0);
  assert.ok(doc.getElementsByTagNameNS(W, "body").length);
});

test("quy định tự nhập được áp dụng", async () => {
  const spec = normalizeSpec({ ...DEFAULT_SPEC, font: "Arial", size: 12, marginLeft: 3.5, frontRoman: "upperRoman" });
  const { data } = await formatDocx(fixture("lon-xon.docx"), spec);
  const { doc } = await open(data);
  const sects = wAll(doc, "sectPr");
  assert.equal(wAttr(wChild(sects[1], "pgNumType"), "fmt"), "upperRoman");
  assert.equal(wAttr(wChild(sects[2], "pgMar"), "left"), String(cmToTwip(3.5)));
  assert.ok(wAll(doc, "rFonts").some((e) => wAttr(e, "ascii") === "Arial"));
});

test("từ chối file không phải .docx", async () => {
  await assert.rejects(formatDocx(new TextEncoder().encode("không phải zip"), DEFAULT_SPEC), /docx/);
});

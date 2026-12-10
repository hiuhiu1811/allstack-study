"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { DEFAULT_SPEC, normalizeSpec, type Align, type FormatSpec, type HeadingSpec } from "@/lib/docx/spec.ts";
import type { DocxReport } from "@/lib/docx/format.ts";
import { listWordTemplates, type WordTemplate } from "@/lib/wordTemplates.ts";

const MAX_MB = 20;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const FONTS = ["Times New Roman", "Arial", "Calibri", "Cambria", "Tahoma"];
const ALIGN_NAMES: Record<Align, string> = { both: "Căn đều", left: "Căn trái", center: "Căn giữa", right: "Căn phải" };

type Mode = "default" | "school" | "custom";

export default function ThesisTool() {
  const [mode, setMode] = useState<Mode>("default");
  const [templates, setTemplates] = useState<WordTemplate[]>([]);
  const [tplId, setTplId] = useState("");
  const [custom, setCustom] = useState<FormatSpec>(DEFAULT_SPEC);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ url: string; name: string; report: DocxReport } | null>(null);
  const [dragOn, setDragOn] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listWordTemplates().then((list) => {
      setTemplates(list);
      if (list[0]) setTplId(list[0].id);
    });
  }, []);

  // Dọn đường dẫn tải về cũ để không giữ file trong bộ nhớ
  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url);
  }, [result]);

  const tpl = templates.find((t) => t.id === tplId);
  const spec: FormatSpec = mode === "custom" ? normalizeSpec(custom) : mode === "school" && tpl ? tpl.spec : DEFAULT_SPEC;
  const step = result ? 4 : file ? 3 : 2;

  function pick(f: File | undefined | null) {
    setErr("");
    setResult(null);
    if (!f) return;
    if (!/\.docx$/i.test(f.name)) {
      setErr("Chỉ nhận file Word .docx. Nếu là file .doc cũ, mở bằng Word rồi Lưu thành (Save As) .docx.");
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setErr(`File lớn hơn ${MAX_MB} MB. Hãy nén bớt hình (Word: chọn hình > Compress Pictures) rồi thử lại.`);
      return;
    }
    setFile(f);
  }

  async function run() {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      // Tải phần xử lý khi cần để trang mở nhanh. Mọi thứ chạy trong trình duyệt.
      const { formatDocx } = await import("@/lib/docx/format.ts");
      const { data, report } = await formatDocx(await file.arrayBuffer(), spec);
      const url = URL.createObjectURL(new Blob([data as BlobPart], { type: DOCX_MIME }));
      setResult({ url, name: file.name.replace(/\.docx$/i, "") + "-da-trinh-bay.docx", report });
    } catch (e) {
      setErr((e as Error).message || "Không xử lý được file này.");
    } finally {
      setBusy(false);
    }
  }

  function again() {
    setFile(null);
    setResult(null);
    setErr("");
    if (input.current) input.current.value = "";
  }

  return (
    <>
      <h1>Trình bày tiểu luận, khóa luận</h1>
      <div className="ok" style={{ marginTop: 0 }}>🔒 File được xử lý ngay trên máy bạn, không tải lên máy chủ. Web không lưu file của bạn.</div>
      <div className="wiz">
        {["1. Chọn quy định", "2. Tải file", "3. Xem báo cáo", "4. Tải về"].map((s, i) => (
          <div key={s} style={{ margin: 0 }} className={i + 1 < step ? "ok" : i + 1 === step ? "on" : ""}>{s}</div>
        ))}
      </div>

      <div className="card">
        <h2>1. Chọn quy định trình bày</h2>
        <div className="row" style={{ marginBottom: 10 }}>
          <button className={"btn sm" + (mode === "default" ? " on" : "")} onClick={() => setMode("default")}>Mặc định</button>
          <button className={"btn sm" + (mode === "school" ? " on" : "")} onClick={() => setMode("school")}>Mẫu trường</button>
          <button
            className={"btn sm" + (mode === "custom" ? " on" : "")}
            onClick={() => {
              if (mode !== "custom") setCustom(spec); // bắt đầu từ quy định đang chọn
              setMode("custom");
            }}
          >
            Tự nhập
          </button>
        </div>
        {mode === "school" && (
          templates.length ? (
            <div className="frm" style={{ marginBottom: 10 }}>
              <label>Trường</label>
              <select value={tplId} onChange={(e) => setTplId(e.target.value)}>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          ) : (
            <div className="warn" style={{ marginBottom: 10 }}>Chưa có mẫu trường nào. Đang dùng quy định Mặc định.</div>
          )
        )}
        {mode === "custom" ? <SpecForm spec={custom} onChange={setCustom} /> : <SpecSummary spec={spec} />}
      </div>

      <div className="card">
        <h2>2. Tải file Word (.docx, tối đa {MAX_MB} MB)</h2>
        <div
          className="drop"
          style={{ cursor: "pointer", background: dragOn ? "#eef4ff" : undefined }}
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOn(true); }}
          onDragLeave={() => setDragOn(false)}
          onDrop={(e) => { e.preventDefault(); setDragOn(false); pick(e.dataTransfer.files[0]); }}
        >
          {file ? <>📄 <b>{file.name}</b> ({(file.size / 1024 / 1024).toFixed(2)} MB) — bấm để chọn file khác</> : "Kéo thả file .docx vào đây hoặc bấm để chọn"}
        </div>
        <input ref={input} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={(e) => pick(e.target.files?.[0])} />
        {err && <div className="err">{err}</div>}
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn primary" disabled={!file || busy} onClick={run}>{busy ? "Đang xử lý…" : "Trình bày lại"}</button>
          <span className="muted" style={{ fontSize: 13 }}>Nên giữ bản gốc. Web tạo file mới, không sửa file của bạn.</span>
        </div>
      </div>

      {result && <Report report={result.report} url={result.url} name={result.name} onAgain={again} />}
    </>
  );
}

function Report({ report: r, url, name, onAgain }: { report: DocxReport; url: string; name: string; onAgain: () => void }) {
  return (
    <div className="card">
      <h2>3. Báo cáo</h2>
      <ul>
        <li>Chỉnh <b>{r.paragraphs}</b> đoạn văn, <b>{r.tables}</b> bảng; file có <b>{r.images}</b> hình.</li>
        <li>Tiêu đề: <b>{r.headings.h1}</b> chương/tiêu đề lớn, <b>{r.headings.h2}</b> mục, <b>{r.headings.h3}</b> tiểu mục.</li>
        <li>
          Đánh số trang 3 phần: bìa {r.parts.cover ? "không đánh số" : "(không có)"}
          {r.parts.front > 0 && <>; phần đầu số La Mã từ “{short(r.parts.frontStart)}”</>}
          ; nội dung số 1, 2, 3… từ “{short(r.parts.contentStart)}”.
        </li>
        <li>Bỏ khoảng trắng thừa ở <b>{r.spacesFixed}</b> đoạn; xóa <b>{r.emptyRemoved}</b> dòng trống/ngắt trang thừa.</li>
        {r.captionsMoved > 0 && <li>Chuyển <b>{r.captionsMoved}</b> tên bảng/hình về đúng chỗ (bảng: tên ở trên; hình: tên ở dưới).</li>}
        {r.captionsRenumbered.length > 0 && (
          <li>Đánh số lại: {r.captionsRenumbered.map((c) => `${c.from} → ${c.to}`).join("; ")}.</li>
        )}
      </ul>
      {r.captionsAdded.length > 0 && (
        <>
          <b>Tên bảng/hình tự đặt (tô vàng trong file):</b>
          <ul>{r.captionsAdded.map((c, i) => <li key={i}><span className="hl">{c}</span></li>)}</ul>
        </>
      )}
      <b>Cần kiểm tra, sửa tay:</b>
      <ul>{r.manual.map((m, i) => <li key={i} className="muted">{m}</li>)}</ul>
      <h2>4. Tải về</h2>
      <div className="row">
        <a className="btn primary" href={url} download={name}>⬇ Tải về {name}</a>
        <button className="btn" onClick={onAgain}>Làm file khác</button>
      </div>
    </div>
  );
}

function short(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > 40 ? t.slice(0, 40) + "…" : t;
}

function SpecSummary({ spec: s }: { spec: FormatSpec }) {
  const h = (x: HeadingSpec) => `${x.size}${x.caps ? " in hoa" : ""}${x.bold ? " đậm" : ""}${x.italic ? " nghiêng" : ""}`;
  return (
    <ul className="muted" style={{ margin: 0, fontSize: 13.5 }}>
      <li>Khổ A4; lề trái {s.marginLeft} cm, phải {s.marginRight} cm, trên {s.marginTop} cm, dưới {s.marginBottom} cm.</li>
      <li>{s.font} cỡ {s.size}; giãn dòng {s.lineSpacing.toLocaleString("vi")}; thụt đầu dòng {s.firstLine} cm; {ALIGN_NAMES[s.align].toLowerCase()}.</li>
      <li>Chương {h(s.h1)}; Mục {h(s.h2)}; Tiểu mục {h(s.h3)}.</li>
      <li>Tên bảng ở trên, tên hình ở dưới, dạng “Bảng 2.1{s.captionSep} …”.</li>
      <li>Số trang {s.pageNumberAlign === "center" ? "giữa" : "bên phải"}, cuối trang; phần đầu {s.frontRoman === "lowerRoman" ? "i, ii, iii" : "I, II, III"}.</li>
    </ul>
  );
}

function SpecForm({ spec, onChange }: { spec: FormatSpec; onChange: (s: FormatSpec) => void }) {
  const set = (patch: Partial<FormatSpec>) => onChange({ ...spec, ...patch });
  const numField = (label: string, key: keyof FormatSpec, step = 0.5) => (
    <Field label={label}>
      <input type="number" step={step} value={spec[key] as number} onChange={(e) => set({ [key]: Number(e.target.value) } as Partial<FormatSpec>)} />
    </Field>
  );
  const head = (label: string, key: "h1" | "h2" | "h3") => {
    const h = spec[key];
    const up = (p: Partial<HeadingSpec>) => set({ [key]: { ...h, ...p } } as Partial<FormatSpec>);
    return (
      <Field label={label}>
        <div className="row" style={{ gap: 8 }}>
          <input type="number" step={0.5} style={{ width: 70 }} value={h.size} onChange={(e) => up({ size: Number(e.target.value) })} />
          <label><input type="checkbox" checked={h.bold} onChange={(e) => up({ bold: e.target.checked })} /> Đậm</label>
          <label><input type="checkbox" checked={h.italic} onChange={(e) => up({ italic: e.target.checked })} /> Nghiêng</label>
          <label><input type="checkbox" checked={h.caps} onChange={(e) => up({ caps: e.target.checked })} /> In hoa</label>
          <select value={h.align} onChange={(e) => up({ align: e.target.value as Align })} style={{ width: "auto" }}>
            {(Object.keys(ALIGN_NAMES) as Align[]).map((a) => <option key={a} value={a}>{ALIGN_NAMES[a]}</option>)}
          </select>
        </div>
      </Field>
    );
  };
  return (
    <div className="frm">
      {numField("Lề trái (cm)", "marginLeft")}
      {numField("Lề phải (cm)", "marginRight")}
      {numField("Lề trên (cm)", "marginTop")}
      {numField("Lề dưới (cm)", "marginBottom")}
      <Field label="Font chữ">
        <select value={spec.font} onChange={(e) => set({ font: e.target.value })}>
          {[...new Set([spec.font, ...FONTS])].map((f) => <option key={f}>{f}</option>)}
        </select>
      </Field>
      {numField("Cỡ chữ", "size")}
      {numField("Giãn dòng", "lineSpacing", 0.05)}
      {numField("Thụt đầu dòng (cm)", "firstLine", 0.25)}
      {numField("Cách sau đoạn (pt)", "spaceAfter", 1)}
      <Field label="Căn lề đoạn văn">
        <select value={spec.align} onChange={(e) => set({ align: e.target.value as Align })}>
          {(Object.keys(ALIGN_NAMES) as Align[]).map((a) => <option key={a} value={a}>{ALIGN_NAMES[a]}</option>)}
        </select>
      </Field>
      {numField("Cỡ chữ trong bảng", "tableSize")}
      {head("Chương", "h1")}
      {head("Mục (1.1)", "h2")}
      {head("Tiểu mục (1.1.1)", "h3")}
      <Field label="Chương sang trang mới">
        <label><input type="checkbox" checked={spec.chapterNewPage} onChange={(e) => set({ chapterNewPage: e.target.checked })} /> Có</label>
      </Field>
      <Field label="Dấu sau số bảng/hình">
        <select value={spec.captionSep} onChange={(e) => set({ captionSep: e.target.value })}>
          <option value=":">Bảng 2.1: Tên</option>
          <option value=".">Bảng 2.1. Tên</option>
        </select>
      </Field>
      <Field label="Vị trí số trang">
        <select value={spec.pageNumberAlign} onChange={(e) => set({ pageNumberAlign: e.target.value as "center" | "right" })}>
          <option value="center">Giữa, cuối trang</option>
          <option value="right">Bên phải, cuối trang</option>
        </select>
      </Field>
      <Field label="Số trang phần đầu">
        <select value={spec.frontRoman} onChange={(e) => set({ frontRoman: e.target.value as FormatSpec["frontRoman"] })}>
          <option value="lowerRoman">i, ii, iii</option>
          <option value="upperRoman">I, II, III</option>
        </select>
      </Field>
      <span />
      <button className="btn sm" onClick={() => onChange(DEFAULT_SPEC)} style={{ justifySelf: "start" }}>Về mặc định</button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <label>{label}</label>
      <div>{children}</div>
    </>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider.tsx";
import { courseStore } from "@/lib/course-store.ts";
import { LANGS, LEVELS, TOPICS, platformFromUrl, urlKey, validUrl, type Course, type Level, type NewCourse } from "@/lib/courses.ts";

const EMPTY: NewCourse = {
  title: "", platform: "", url: "", topic: "Lập trình", level: "Cơ bản", is_free: true,
  language: "vi", hours: null, description: "", image_url: "",
};

const STATUS: Record<string, [string, string]> = {
  pending: ["Chờ duyệt", ""],
  approved: ["Đã duyệt", "t-hoc"],
  hidden: ["Bị ẩn", "t-han"],
};

export default function SuggestPage() {
  const { user, demo } = useAuth();
  const [form, setForm] = useState<NewCourse>(EMPTY);
  const [hoursText, setHoursText] = useState("");
  const [reading, setReading] = useState(false);
  const [readKey, setReadKey] = useState("");
  const [dup, setDup] = useState<{ id: string; title: string; status: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<Course[]>([]);

  const loadMine = useCallback(() => {
    if (user) courseStore.listMine(user.id).then(setMine).catch(() => {});
  }, [user]);
  useEffect(loadMine, [loadMine]);

  const set = <K extends keyof NewCourse>(k: K, v: NewCourse[K]) => setForm((f) => ({ ...f, [k]: v }));

  /** Dán link -> kiểm tra trùng -> đọc tiêu đề, ảnh để điền sẵn. */
  const readLink = async (url: string) => {
    const u = url.trim();
    if (!validUrl(u) || urlKey(u) === readKey) return;
    setReadKey(urlKey(u));
    setMsg("");
    setDup(null);
    try {
      const d = await courseStore.findByUrl(u);
      if (d) { setDup(d); return; }
    } catch { /* chưa chạy SQL: bỏ qua bước kiểm tra trùng */ }
    setReading(true);
    try {
      const res = await fetch("/api/link-preview?url=" + encodeURIComponent(u));
      const j = await res.json();
      if (!res.ok) {
        setMsg(j.error || "Không đọc được trang. Bạn tự điền thông tin nhé.");
        setForm((f) => ({ ...f, platform: f.platform || platformFromUrl(u) }));
      } else {
        setForm((f) => ({
          ...f,
          title: f.title || j.title || "",
          platform: f.platform || j.platform || platformFromUrl(u),
          description: f.description || j.description || "",
          image_url: j.image || f.image_url,
        }));
      }
    } catch {
      setMsg("Không đọc được trang. Bạn tự điền thông tin nhé.");
    }
    setReading(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    const url = form.url.trim();
    if (!validUrl(url)) { setMsg("Link không hợp lệ. Link phải bắt đầu bằng http:// hoặc https://"); return; }
    if (form.title.trim().length < 2) { setMsg("Hãy nhập tên khóa học."); return; }
    const hours = hoursText.trim() ? Number(hoursText.replace(",", ".")) : null;
    if (hours !== null && (!Number.isFinite(hours) || hours <= 0 || hours > 5000)) { setMsg("Thời lượng phải là số giờ (lớn hơn 0)."); return; }
    if (dup) { setMsg("Link này đã có trong thư viện."); return; }
    setBusy(true);
    try {
      await courseStore.suggest({
        ...form,
        url,
        title: form.title.trim(),
        platform: form.platform.trim() || platformFromUrl(url),
        description: form.description.trim().slice(0, 2000),
        hours,
      });
      setForm(EMPTY);
      setHoursText("");
      setReadKey("");
      setMsg("Đã gửi đề xuất. Khóa học sẽ hiện trong Thư viện sau khi được kiểm duyệt. Cảm ơn bạn!");
      loadMine();
    } catch (err) {
      setMsg("Chưa gửi được: " + (err instanceof Error ? err.message : ""));
    }
    setBusy(false);
  };

  return (
    <>
      <div className="row" style={{ marginBottom: 6 }}>
        <Link href="/khoa-hoc" className="btn sm">‹ Thư viện</Link>
      </div>
      <h1>Đề xuất khóa học</h1>
      {demo && <div className="warn" style={{ marginBottom: 10 }}>Chế độ thử chưa lưu được đề xuất. Bạn vẫn có thể thử phần đọc link.</div>}
      <div className="grid g2" style={{ alignItems: "start" }}>
        <form className="card" onSubmit={submit}>
          <div className="frm">
            <span className="muted">Link khóa học *</span>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <input
                style={{ flex: 1, minWidth: 0 }}
                placeholder="Dán link, ví dụ https://www.coursera.org/learn/…"
                value={form.url}
                onChange={(e) => { set("url", e.target.value); setDup(null); }}
                onBlur={(e) => readLink(e.target.value)}
                onPaste={(e) => { const t = e.clipboardData.getData("text"); setTimeout(() => readLink(t), 0); }}
              />
              <button type="button" className="btn sm" disabled={reading} onClick={() => { setReadKey(""); readLink(form.url); }}>
                {reading ? "Đang đọc…" : "Đọc link"}
              </button>
            </div>
            <span className="muted">Tên khóa học *</span>
            <input value={form.title} maxLength={200} onChange={(e) => set("title", e.target.value)} />
            <span className="muted">Nền tảng</span>
            <input value={form.platform} maxLength={80} placeholder="YouTube, Coursera…" onChange={(e) => set("platform", e.target.value)} />
            <span className="muted">Chủ đề</span>
            <select value={form.topic} onChange={(e) => set("topic", e.target.value)}>
              {TOPICS.map((t) => <option key={t}>{t}</option>)}
            </select>
            <span className="muted">Trình độ</span>
            <select value={form.level} onChange={(e) => set("level", e.target.value as Level)}>
              {LEVELS.map((t) => <option key={t}>{t}</option>)}
            </select>
            <span className="muted">Chi phí</span>
            <div className="row">
              <label><input type="radio" checked={form.is_free} onChange={() => set("is_free", true)} /> Miễn phí</label>
              <label><input type="radio" checked={!form.is_free} onChange={() => set("is_free", false)} /> Có phí</label>
            </div>
            <span className="muted">Ngôn ngữ</span>
            <select value={form.language} onChange={(e) => set("language", e.target.value as NewCourse["language"])}>
              {LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
            <span className="muted">Thời lượng (giờ)</span>
            <input inputMode="decimal" placeholder="Ví dụ 12" value={hoursText} onChange={(e) => setHoursText(e.target.value)} />
            <span className="muted">Mô tả</span>
            <textarea value={form.description} maxLength={2000} style={{ minHeight: 80 }} onChange={(e) => set("description", e.target.value)} />
          </div>
          {form.image_url && (
            <div className="thumb" style={{ marginTop: 8 }}>
              <img src={form.image_url} alt="" referrerPolicy="no-referrer" />
            </div>
          )}
          {dup && (
            <div className="warn" style={{ marginTop: 8 }}>
              Link này đã có: <b>{dup.title}</b> ({dup.status === "approved" ? "đang hiện trong Thư viện" : dup.status === "pending" ? "đang chờ duyệt" : "đã bị ẩn"}).
            </div>
          )}
          {msg && <div className="warn" style={{ marginTop: 8 }}>{msg}</div>}
          <div style={{ marginTop: 10 }}>
            <button className="btn primary" disabled={busy || demo || !!dup}>{busy ? "Đang gửi…" : "Gửi đề xuất"}</button>
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
            AllStack chỉ lưu thông tin và link tới khóa học gốc. Đề xuất được kiểm duyệt trước khi hiện.
          </div>
        </form>
        <div className="card">
          <h2>Khóa bạn đã đề xuất</h2>
          {mine.length === 0 ? <div className="muted">Chưa có.</div> : (
            <ul className="todo">
              {mine.map((c) => (
                <li key={c.id}>
                  <span style={{ flex: 1 }}>
                    <a href={c.url} target="_blank" rel="noopener noreferrer">{c.title}</a>
                    <div className="muted" style={{ fontSize: 12 }}>{c.platform} · {c.topic}</div>
                  </span>
                  <span className={"tag " + STATUS[c.status][1]}>{STATUS[c.status][0]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

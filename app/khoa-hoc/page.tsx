"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider.tsx";
import { CourseReviews } from "@/components/CourseReviews.tsx";
import { courseStore } from "@/lib/course-store.ts";
import {
  EMPTY_FILTERS, LANGS, LEVELS, TOPICS, feeLabel, filterCourses, langLabel, starText,
  type Course, type Filters,
} from "@/lib/courses.ts";

export default function LibraryPage() {
  const { user, demo } = useAuth();
  const router = useRouter();
  const [all, setAll] = useState<Course[] | null>(null);
  const [err, setErr] = useState("");
  const [f, setF] = useState<Filters>(EMPTY_FILTERS);
  const [open, setOpen] = useState<string | null>(null);
  const [needLogin, setNeedLogin] = useState(false);

  const load = () =>
    courseStore.listApproved().then(setAll).catch((e) => {
      setAll([]);
      setErr("Chưa tải được thư viện: " + (e instanceof Error ? e.message : "") + ". Nếu vừa cài, hãy chạy file supabase/05-khoa-hoc.sql.");
    });
  useEffect(() => { load(); }, []);

  const list = useMemo(() => (all ? filterCourses(all, f) : []), [all, f]);
  const topics = useMemo(() => {
    const extra = (all ?? []).map((c) => c.topic).filter((t) => !(TOPICS as readonly string[]).includes(t));
    return [...TOPICS, ...new Set(extra)];
  }, [all]);
  const opened = all?.find((c) => c.id === open) ?? null;

  const toggle = (key: "topics" | "levels" | "langs", v: string) =>
    setF((x) => ({ ...x, [key]: x[key].includes(v) ? x[key].filter((y) => y !== v) : [...x[key], v] }));

  const learn = (c: Course) => {
    if (!user && !demo) { setNeedLogin(true); return; }
    router.push(`/khoa-hoc/lo-trinh/moi?course=${encodeURIComponent(c.id)}`);
  };

  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <h1 style={{ margin: 0 }}>Thư viện khóa học</h1>
        <span className="spacer" />
        {(user || demo) && <Link className="btn sm primary" href="/khoa-hoc/de-xuat">+ Đề xuất khóa học</Link>}
      </div>
      {needLogin && (
        <div className="warn" style={{ marginBottom: 10 }}>
          Bạn cần đăng nhập để tạo lộ trình học từ khóa này. <Link href="/dang-nhap">Đăng nhập</Link>
        </div>
      )}
      {err && <div className="warn" style={{ marginBottom: 10 }}>{err}</div>}
      <div className="courses">
        <div className="card filters">
          <input
            placeholder="🔍 Tìm khóa học…"
            value={f.q}
            onChange={(e) => setF({ ...f, q: e.target.value })}
            style={{ width: "100%" }}
          />
          <h3>Chủ đề</h3>
          {topics.map((t) => (
            <label key={t}><input type="checkbox" checked={f.topics.includes(t)} onChange={() => toggle("topics", t)} /> {t}</label>
          ))}
          <h3>Trình độ</h3>
          {LEVELS.map((l) => (
            <label key={l}><input type="checkbox" checked={f.levels.includes(l)} onChange={() => toggle("levels", l)} /> {l}</label>
          ))}
          <h3>Chi phí</h3>
          {([["all", "Tất cả"], ["free", "Miễn phí"], ["paid", "Có phí"]] as const).map(([v, t]) => (
            <label key={v}><input type="radio" name="fee" checked={f.fee === v} onChange={() => setF({ ...f, fee: v })} /> {t}</label>
          ))}
          <h3>Ngôn ngữ</h3>
          {LANGS.map((l) => (
            <label key={l.value}><input type="checkbox" checked={f.langs.includes(l.value)} onChange={() => toggle("langs", l.value)} /> {l.label}</label>
          ))}
          <h3>Sắp xếp</h3>
          <select style={{ width: "100%" }} value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value as Filters["sort"] })}>
            <option value="rating">Đánh giá cao nhất</option>
            <option value="newest">Mới thêm</option>
            <option value="hours_asc">Thời lượng ngắn trước</option>
            <option value="hours_desc">Thời lượng dài trước</option>
          </select>
          <div style={{ marginTop: 10 }}>
            <button className="btn sm" onClick={() => setF(EMPTY_FILTERS)}>Bỏ lọc</button>
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            Không chọn ô nào trong một nhóm nghĩa là lấy tất cả.
          </div>
        </div>
        <div>
          {all === null ? (
            <div className="center">Đang tải…</div>
          ) : (
            <>
              <div className="muted" style={{ marginBottom: 8, fontSize: 13 }}>{list.length} khóa học</div>
              {list.length === 0 ? (
                <div className="card muted">Không có khóa học nào khớp bộ lọc.</div>
              ) : (
                <div className="clist">
                  {list.map((c) => (
                    <div className={"card ccard" + (open === c.id ? " sel" : "")} key={c.id}>
                      <div className="thumb">
                        {c.image_url ? <img src={c.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" /> : c.platform || "Khóa học"}
                      </div>
                      <b>{c.title}</b>
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        {[c.platform, c.topic, c.level, feeLabel(c), langLabel(c.language), c.hours ? `${c.hours} giờ` : ""].filter(Boolean).join(" · ")}
                      </div>
                      {c.description && <div className="cdesc">{c.description}</div>}
                      <div style={{ fontSize: 13 }}>
                        {c.rating_count > 0
                          ? <><span className="stars">{starText(c.rating_avg)}</span> {c.rating_avg.toFixed(1).replace(".", ",")} ({c.rating_count})</>
                          : <span className="muted">Chưa có đánh giá</span>}
                      </div>
                      <div className="row" style={{ marginTop: 6 }}>
                        <a className="btn sm primary" href={c.url} target="_blank" rel="noopener noreferrer">Đến khóa học ↗</a>
                        <button className="btn sm" onClick={() => learn(c)}>📚 Học khóa này</button>
                        <button className={"btn sm" + (open === c.id ? " on" : "")} onClick={() => setOpen(open === c.id ? null : c.id)}>
                          Đánh giá
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {opened && (
                <CourseReviews
                  key={opened.id}
                  course={opened}
                  onChanged={load}
                  onClose={() => setOpen(null)}
                />
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}

"use client";

// Hàng chờ kiểm duyệt: khóa học chờ duyệt, bình luận chờ duyệt, bình luận bị báo cáo.
// Dành cho quản trị viên và kiểm duyệt viên. Quyền thật được kiểm tra trong SQL (RLS + hàm moderate_review).
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider.tsx";
import { courseStore, type QueueReview, type Role } from "@/lib/course-store.ts";
import { feeLabel, langLabel, starText, type Course } from "@/lib/courses.ts";

type Tab = "courses" | "pending" | "reported";

export default function ModerationPage() {
  const { user, demo } = useAuth();
  const [role, setRole] = useState<Role | null>(null);
  const [tab, setTab] = useState<Tab>("courses");
  const [courses, setCourses] = useState<Course[]>([]);
  const [pending, setPending] = useState<QueueReview[]>([]);
  const [reported, setReported] = useState<QueueReview[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, b, c] = await Promise.all([
        courseStore.listByStatus("pending"),
        courseStore.reviewQueue("pending"),
        courseStore.reviewQueue("reported"),
      ]);
      setCourses(a); setPending(b); setReported(c);
    } catch (e) {
      setMsg("Chưa tải được: " + (e instanceof Error ? e.message : "") + ". Hãy chạy file supabase/05-khoa-hoc.sql.");
    }
  }, []);

  useEffect(() => {
    if (demo || !user) { setRole("guest"); return; }
    courseStore.myRole().then((r) => {
      setRole(r);
      if (r === "admin" || r === "moderator") load();
    });
  }, [demo, user, load]);

  if (demo) return <div className="card">Trang này cần Supabase. Chế độ thử chưa dùng được.</div>;
  if (role === null) return <div className="center">Đang kiểm tra quyền…</div>;
  if (role !== "admin" && role !== "moderator") {
    return <div className="card">Trang này chỉ dành cho quản trị viên và kiểm duyệt viên.</div>;
  }

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    setMsg("");
    try { await fn(); setMsg(done); } catch (e) { setMsg("Không thực hiện được: " + (e instanceof Error ? e.message : "")); }
    await load();
    setBusy(false);
  };

  const courseAct = (c: Course, act: "approve" | "hide" | "delete") => {
    if (act === "delete" && !confirm(`Xóa hẳn khóa "${c.title}"? Các đánh giá của khóa cũng bị xóa.`)) return;
    run(
      () => act === "delete" ? courseStore.remove(c.id) : courseStore.setStatus(c.id, act === "approve" ? "approved" : "hidden"),
      act === "approve" ? `Đã duyệt: ${c.title}` : act === "hide" ? `Đã ẩn: ${c.title}` : `Đã xóa: ${c.title}`,
    );
  };

  const approveAll = () => {
    if (!confirm(`Duyệt tất cả ${courses.length} khóa đang chờ?`)) return;
    run(() => courseStore.setStatus(courses.map((c) => c.id), "approved"), `Đã duyệt ${courses.length} khóa học.`);
  };

  const reviewAct = (r: QueueReview, act: "approve" | "hide" | "delete") => {
    if (act === "delete" && !confirm("Xóa hẳn bình luận này?")) return;
    run(() => courseStore.moderateReview(r.id, act), act === "approve" ? "Đã duyệt bình luận." : act === "hide" ? "Đã ẩn bình luận." : "Đã xóa bình luận.");
  };

  const reviewList = (list: QueueReview[], reportedTab: boolean) =>
    list.length === 0 ? <div className="muted">Không có bình luận nào.</div> : (
      <ul className="todo">
        {list.map((r) => (
          <li key={r.id}>
            <span style={{ flex: 1 }}>
              <b>{r.author_name}</b> <span className="stars">{starText(r.rating)}</span>{" "}
              <span className="muted" style={{ fontSize: 12 }}>về «{r.course_title}» · {new Date(r.updated_at).toLocaleString("vi-VN")}</span>
              {reportedTab && <span className="tag t-han" style={{ marginLeft: 6 }}>{r.report_count} báo cáo{r.status === "hidden" ? " · đang ẩn" : ""}</span>}
              <div style={{ whiteSpace: "pre-wrap" }}>{r.comment}</div>
            </span>
            <span className="row" style={{ flexWrap: "nowrap" }}>
              <button className="btn sm primary" disabled={busy} onClick={() => reviewAct(r, "approve")}>{reportedTab ? "Giữ lại" : "Duyệt"}</button>
              <button className="btn sm" disabled={busy || r.status === "hidden"} onClick={() => reviewAct(r, "hide")}>Ẩn</button>
              <button className="btn sm danger" disabled={busy} onClick={() => reviewAct(r, "delete")}>Xóa</button>
            </span>
          </li>
        ))}
      </ul>
    );

  return (
    <>
      <h1>Kiểm duyệt nội dung</h1>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className={"btn sm" + (tab === "courses" ? " on" : "")} onClick={() => setTab("courses")}>Khóa học chờ duyệt ({courses.length})</button>
        <button className={"btn sm" + (tab === "pending" ? " on" : "")} onClick={() => setTab("pending")}>Bình luận chờ duyệt ({pending.length})</button>
        <button className={"btn sm" + (tab === "reported" ? " on" : "")} onClick={() => setTab("reported")}>Bị báo cáo ({reported.length})</button>
        <span className="spacer" />
        <button className="btn sm" onClick={load} disabled={busy}>↻ Tải lại</button>
      </div>
      {msg && <div className="warn" style={{ marginBottom: 10 }}>{msg}</div>}
      <div className="card">
        {tab === "courses" && (courses.length === 0 ? <div className="muted">Không có khóa học nào chờ duyệt.</div> : (
          <>
            <div className="row" style={{ marginBottom: 6 }}>
              <span className="muted" style={{ fontSize: 12.5 }}>Mở link để kiểm tra trước khi duyệt. Có thể sửa thông tin khóa trong Supabase &gt; Table Editor &gt; courses.</span>
              <span className="spacer" />
              <button className="btn sm" disabled={busy} onClick={approveAll}>Duyệt tất cả</button>
            </div>
            <ul className="todo">
              {courses.map((c) => (
                <li key={c.id}>
                  <span style={{ flex: 1 }}>
                    <a href={c.url} target="_blank" rel="noopener noreferrer"><b>{c.title}</b> ↗</a>
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {[c.platform, c.topic, c.level, feeLabel(c), langLabel(c.language), c.hours ? `${c.hours} giờ` : ""].filter(Boolean).join(" · ")}
                    </div>
                    {c.description && <div style={{ fontSize: 12.5 }}>{c.description}</div>}
                    <div className="muted" style={{ fontSize: 11.5 }}>{c.url}</div>
                  </span>
                  <span className="row" style={{ flexWrap: "nowrap" }}>
                    <button className="btn sm primary" disabled={busy} onClick={() => courseAct(c, "approve")}>Duyệt</button>
                    <button className="btn sm" disabled={busy} onClick={() => courseAct(c, "hide")}>Ẩn</button>
                    <button className="btn sm danger" disabled={busy} onClick={() => courseAct(c, "delete")}>Xóa</button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ))}
        {tab === "pending" && reviewList(pending, false)}
        {tab === "reported" && reviewList(reported, true)}
      </div>
    </>
  );
}

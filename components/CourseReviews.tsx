"use client";

// Khung đánh giá và bình luận của một khóa học (mở từ Thư viện).
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider.tsx";
import { courseStore, DEMO_MSG } from "@/lib/course-store.ts";
import { hasLink, starText, type Course, type Review } from "@/lib/courses.ts";

export function CourseReviews({ course, onChanged, onClose }: { course: Course; onChanged: () => void; onClose: () => void }) {
  const { user, demo } = useAuth();
  const box = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<Review[]>([]);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const mine = list.find((r) => r.user_id === user?.id) ?? null;

  const load = useCallback(async () => {
    try {
      setList(await courseStore.listReviews(course.id));
    } catch (e) {
      setMsg("Chưa tải được bình luận: " + (e instanceof Error ? e.message : ""));
    }
  }, [course.id]);

  useEffect(() => {
    load();
    box.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [load]);

  const startEdit = () => {
    setRating(mine?.rating ?? 0);
    setComment(mine?.comment ?? "");
    setEditing(true);
    setMsg("");
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1) { setMsg("Hãy chọn số sao (1 đến 5)."); return; }
    setBusy(true);
    try {
      const r = await courseStore.saveReview(course.id, rating, comment.trim(), mine?.id);
      setEditing(false);
      setMsg(r.status === "pending"
        ? "Đã lưu. Bình luận có link hoặc từ ngữ cần xem lại nên sẽ hiện sau khi được duyệt (điểm sao vẫn được tính)."
        : "Đã lưu đánh giá của bạn.");
      await load();
      onChanged();
    } catch (err) {
      setMsg("Không lưu được: " + (err instanceof Error ? err.message : ""));
    }
    setBusy(false);
  };

  const remove = async () => {
    if (!mine || !confirm("Xóa đánh giá của bạn?")) return;
    try {
      await courseStore.deleteReview(mine.id);
      setMsg("Đã xóa đánh giá.");
      await load();
      onChanged();
    } catch (err) {
      setMsg("Không xóa được: " + (err instanceof Error ? err.message : ""));
    }
  };

  const report = async (r: Review) => {
    const reason = prompt("Lý do báo cáo bình luận này (không bắt buộc):", "");
    if (reason === null) return;
    try {
      await courseStore.report(r.id, reason.slice(0, 300));
      setMsg("Cảm ơn bạn. Bình luận bị 3 người báo cáo sẽ tự ẩn chờ kiểm duyệt.");
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Không gửi được báo cáo.");
    }
  };

  const others = list.filter((r) => r.user_id !== user?.id && r.comment);

  return (
    <div className="card" style={{ marginTop: 12 }} ref={box}>
      <div className="row">
        <h2 style={{ margin: 0 }}>Đánh giá: {course.title}</h2>
        <span className="spacer" />
        <button className="btn sm" onClick={onClose}>Đóng</button>
      </div>

      <div style={{ margin: "10px 0" }}>
        {demo ? (
          <div className="muted">{DEMO_MSG}</div>
        ) : !user ? (
          <div className="muted"><Link href="/dang-nhap">Đăng nhập</Link> để đánh giá và bình luận.</div>
        ) : editing ? (
          <form onSubmit={save}>
            <div className="row">
              <span className="muted">Số sao:</span>
              <span className="starpick">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button type="button" key={n} className={n <= rating ? "on" : ""} onClick={() => setRating(n)} title={`${n} sao`}>★</button>
                ))}
              </span>
            </div>
            <textarea
              placeholder="Nhận xét của bạn (không bắt buộc)…"
              value={comment}
              maxLength={2000}
              onChange={(e) => setComment(e.target.value)}
              style={{ width: "100%", minHeight: 70, marginTop: 6 }}
            />
            {hasLink(comment) && <div className="muted" style={{ fontSize: 12 }}>Bình luận có link sẽ chờ kiểm duyệt trước khi hiện.</div>}
            <div className="row" style={{ marginTop: 6 }}>
              <button className="btn sm primary" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</button>
              <button type="button" className="btn sm" onClick={() => setEditing(false)}>Hủy</button>
            </div>
          </form>
        ) : mine ? (
          <div className="myreview">
            <b>Đánh giá của bạn</b> <span className="stars">{starText(mine.rating)}</span>
            {mine.status === "pending" && <span className="tag" style={{ marginLeft: 6 }}>Chờ duyệt</span>}
            {mine.status === "hidden" && <span className="tag t-han" style={{ marginLeft: 6 }}>Đang ẩn</span>}
            {mine.comment && <div>{mine.comment}</div>}
            <div className="row" style={{ marginTop: 4 }}>
              <button className="btn sm" onClick={startEdit}>Sửa</button>
              <button className="btn sm danger" onClick={remove}>Xóa</button>
            </div>
          </div>
        ) : (
          <button className="btn sm primary" onClick={startEdit}>★ Viết đánh giá</button>
        )}
      </div>
      {msg && <div className="warn" style={{ marginBottom: 8 }}>{msg}</div>}

      {others.length === 0 ? (
        <div className="muted" style={{ fontSize: 13 }}>Chưa có bình luận nào.</div>
      ) : (
        <ul className="todo" style={{ fontSize: 13 }}>
          {others.map((r) => (
            <li key={r.id}>
              <span style={{ flex: 1 }}>
                <b>{r.author_name || "Thành viên"}</b> <span className="stars">{starText(r.rating)}</span>{" "}
                <span className="muted" style={{ fontSize: 12 }}>{new Date(r.updated_at).toLocaleDateString("vi-VN")}</span>
                {r.status !== "visible" && <span className="tag" style={{ marginLeft: 6 }}>{r.status === "pending" ? "Chờ duyệt" : "Đang ẩn"}</span>}
                <br />
                <span style={{ whiteSpace: "pre-wrap" }}>{r.comment}</span>{" "}
                {user && !demo && (
                  <a href="#" className="muted" style={{ fontSize: 12 }} onClick={(e) => { e.preventDefault(); report(r); }}>Báo cáo</a>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

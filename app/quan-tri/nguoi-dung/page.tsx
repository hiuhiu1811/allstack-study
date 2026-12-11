"use client";

// Quản lý vai trò (quản trị viên, kiểm duyệt viên) và danh sách từ cấm. Chỉ quản trị viên.
// Quyền thật được kiểm tra trong SQL (hàm set_user_role, list_staff, RLS bảng banned_words).
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider.tsx";
import { courseStore, type Role, type StaffRow } from "@/lib/course-store.ts";

const ROLE_NAME: Record<string, string> = { admin: "Quản trị viên", moderator: "Kiểm duyệt viên" };

export default function UsersPage() {
  const { user, demo } = useAuth();
  const [role, setRole] = useState<Role | null>(null);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [email, setEmail] = useState("");
  const [newRole, setNewRole] = useState<"moderator" | "admin">("moderator");
  const [words, setWords] = useState<string[]>([]);
  const [word, setWord] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, w] = await Promise.all([courseStore.listStaff(), courseStore.bannedWords()]);
      setStaff(s); setWords(w);
    } catch (e) {
      setMsg("Chưa tải được: " + (e instanceof Error ? e.message : "") + ". Hãy chạy file supabase/05-khoa-hoc.sql.");
    }
  }, []);

  useEffect(() => {
    if (demo || !user) { setRole("guest"); return; }
    courseStore.myRole().then((r) => { setRole(r); if (r === "admin") load(); });
  }, [demo, user, load]);

  if (demo) return <div className="card">Trang này cần Supabase. Chế độ thử chưa dùng được.</div>;
  if (role === null) return <div className="center">Đang kiểm tra quyền…</div>;
  if (role !== "admin") return <div className="card">Trang này chỉ dành cho quản trị viên.</div>;

  const run = async (fn: () => Promise<string | void>, done?: string) => {
    setBusy(true);
    setMsg("");
    try { const r = await fn(); setMsg(done ?? (r || "Xong.")); } catch (e) { setMsg("Không thực hiện được: " + (e instanceof Error ? e.message : "")); }
    await load();
    setBusy(false);
  };

  const grant = (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(em)) { setMsg("Email chưa đúng."); return; }
    run(async () => { const r = await courseStore.setRole(em, newRole); setEmail(""); return `${r}: ${ROLE_NAME[newRole]}.`; });
  };

  const revoke = (s: StaffRow) => {
    if (!confirm(`Thu hồi quyền ${ROLE_NAME[s.role]} của ${s.email}?`)) return;
    run(() => courseStore.setRole(s.email, "member"), `Đã thu hồi quyền của ${s.email}.`);
  };

  const addWord = (e: React.FormEvent) => {
    e.preventDefault();
    const w = word.trim();
    if (!w) return;
    run(async () => { await courseStore.addBannedWord(w); setWord(""); }, `Đã thêm từ cấm "${w}".`);
  };

  return (
    <>
      <h1>Người dùng và từ cấm</h1>
      {msg && <div className="warn" style={{ marginBottom: 10 }}>{msg}</div>}
      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="card">
          <h2>Cấp quyền</h2>
          <form className="row" onSubmit={grant}>
            <input type="email" placeholder="Email người dùng" value={email} onChange={(e) => setEmail(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as "moderator" | "admin")}>
              <option value="moderator">Kiểm duyệt viên</option>
              <option value="admin">Quản trị viên</option>
            </select>
            <button className="btn primary" disabled={busy}>Cấp quyền</button>
          </form>
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
            Người đó phải đăng nhập web ít nhất một lần. Kiểm duyệt viên chỉ thấy trang Kiểm duyệt (duyệt khóa học, bình luận). Quản trị viên có toàn quyền.
          </div>
          <h3>Đang có quyền ({staff.length})</h3>
          <ul className="todo">
            {staff.map((s) => (
              <li key={s.id}>
                <span style={{ flex: 1 }}>{s.display_name || s.email}<div className="muted" style={{ fontSize: 12 }}>{s.email}</div></span>
                <span className={"tag " + (s.role === "admin" ? "t-hop" : "t-hoc")}>{ROLE_NAME[s.role]}</span>
                {s.id !== user?.id && <button className="btn sm danger" disabled={busy} onClick={() => revoke(s)}>Thu hồi</button>}
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2>Từ cấm trong bình luận</h2>
          <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>
            Bình luận chứa một trong các từ này (khớp nguyên từ, không phân biệt hoa thường) hoặc chứa link sẽ phải chờ duyệt.
          </div>
          <form className="row" onSubmit={addWord}>
            <input placeholder="Thêm từ hoặc cụm từ" value={word} maxLength={60} onChange={(e) => setWord(e.target.value)} style={{ flex: 1 }} />
            <button className="btn primary" disabled={busy}>Thêm</button>
          </form>
          <div className="wordlist">
            {words.map((w) => (
              <span key={w} className="tag">
                {w}{" "}
                <button title="Xóa" disabled={busy} onClick={() => run(() => courseStore.removeBannedWord(w), `Đã xóa từ "${w}".`)}>×</button>
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider.tsx";
import { groups } from "@/lib/group-store.ts";
import type { GroupWithRole } from "@/lib/groups.ts";

/** Lấy mã mời từ link dán vào (…/nhom/tham-gia/<mã>) hoặc chính mã. */
function codeFrom(s: string): string {
  const m = /tham-gia\/([\w-]+)/.exec(s);
  return (m ? m[1] : s.trim()).replace(/[^\w-]/g, "");
}

export default function MyGroupsPage() {
  const router = useRouter();
  const { demo } = useAuth();
  const [list, setList] = useState<GroupWithRole[] | null>(null);
  const [invites, setInvites] = useState<{ code: string; group_id: string; group_name: string }[]>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await groups.listGroups());
      setInvites(await groups.myInvites());
      setErr("");
    } catch (e) {
      setList([]);
      setErr("Chưa tải được nhóm: " + (e as Error).message + ". Bạn đã chạy file supabase/06-nhom.sql chưa?");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const g = await groups.createGroup(name.trim());
      router.push("/nhom/" + g.id);
    } catch (x) {
      setErr("Chưa tạo được nhóm: " + (x as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <h1>Nhóm của tôi</h1>
      {err && <div className="err">{err}</div>}
      {invites.length > 0 && (
        <div className="card" style={{ marginBottom: 12 }}>
          <h2>Lời mời đang chờ bạn</h2>
          <ul className="todo">
            {invites.map((i) => (
              <li key={i.code}>
                <span style={{ flex: 1 }}>Nhóm <b>{i.group_name}</b> mời bạn tham gia</span>
                <Link className="btn sm primary" href={"/nhom/tham-gia/" + i.code}>Xem và tham gia</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid g2">
        <div className="card">
          <h2>Các nhóm</h2>
          {list === null ? <div className="muted">Đang tải…</div>
            : list.length === 0 ? <div className="muted">Bạn chưa ở trong nhóm nào. Tạo nhóm mới hoặc dán link mời ở bên cạnh.</div>
            : (
              <ul className="todo">
                {list.map((g) => (
                  <li key={g.id} className="evrow" onClick={() => router.push("/nhom/" + g.id)}>
                    <span style={{ flex: 1 }}><b>{g.name}</b>{g.description && <span className="muted"> · {g.description}</span>}</span>
                    <span className={"tag " + (g.role === "leader" ? "t-hop" : "")}>{g.role === "leader" ? "Trưởng nhóm" : "Thành viên"}</span>
                  </li>
                ))}
              </ul>
            )}
        </div>
        <div className="card">
          <h2>Tạo nhóm mới</h2>
          <form className="row" onSubmit={create}>
            <input style={{ flex: 1 }} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="VD: Nhóm 3 - Kinh tế vĩ mô" />
            <button className="btn primary" disabled={busy || !name.trim()}>Tạo nhóm</button>
          </form>
          <p className="muted" style={{ fontSize: 12.5 }}>Bạn sẽ là trưởng nhóm: được sửa thông tin nhóm, chốt lịch họp và xóa thành viên.</p>
          <h2 style={{ marginTop: 16 }}>Tham gia bằng link mời</h2>
          <form className="row" onSubmit={(e) => { e.preventDefault(); const c = codeFrom(code); if (c) router.push("/nhom/tham-gia/" + c); }}>
            <input style={{ flex: 1 }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Dán link mời hoặc mã mời" disabled={demo} />
            <button className="btn" disabled={demo || !codeFrom(code)}>Tham gia</button>
          </form>
          {demo && <p className="muted" style={{ fontSize: 12.5 }}>Chế độ thử chỉ có một mình bạn, chưa mời hay tham gia nhóm của người khác được.</p>}
        </div>
      </div>
    </>
  );
}

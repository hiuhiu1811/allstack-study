"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider.tsx";
import { useGroup } from "@/components/GroupContext.tsx";
import { ymd } from "@/lib/dates.ts";
import { ago, fileIcon, type GroupFile } from "@/lib/drive.ts";
import { drive } from "@/lib/drive-client.ts";
import { groups } from "@/lib/group-store.ts";
import { isLate, memberName, slotLabel, type GroupTask, type Invite, type Poll } from "@/lib/groups.ts";

type Msg = { ok: boolean; text: string } | null;

export default function GroupOverview() {
  const router = useRouter();
  const { demo } = useAuth();
  const { group, members, me, leader, reload } = useGroup();
  const [tasks, setTasks] = useState<GroupTask[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [files, setFiles] = useState<GroupFile[] | null>(null);
  const [name, setName] = useState(group.name);
  const [desc, setDesc] = useState(group.description);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const today = ymd(new Date());

  const load = useCallback(async () => {
    const [t, p, i] = await Promise.all([
      groups.listTasks(group.id).catch(() => []),
      groups.listPolls(group.id).catch(() => []),
      groups.listInvites(group.id).catch(() => []),
    ]);
    setTasks(t);
    setPolls(p);
    setInvites(i);
    if (!demo) drive.state(group.id).then((s) => setFiles(s.files)).catch(() => setFiles([]));
  }, [group.id, demo]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };
  const link = (c: string) => `${window.location.origin}/nhom/tham-gia/${c}`;
  const copy = (c: string) => act(() => navigator.clipboard.writeText(link(c)), "Đã chép link mời. Gửi link này cho bạn cùng nhóm qua Zalo, Messenger…");

  const open = tasks.filter((t) => t.status !== "done");
  const late = open.filter((t) => isLate(t, today));
  const mine = open.filter((t) => t.assignee_id === me.id);
  const openPolls = polls.filter((p) => p.status === "open");
  const closed = polls.filter((p) => p.status === "closed" && p.final_slot != null).slice(0, 3);
  const leaders = members.filter((m) => m.role === "leader");

  return (
    <>
      {msg && <div className={msg.ok ? "ok" : "err"}>{msg.text}</div>}
      <div className="grid g4" style={{ marginBottom: 12 }}>
        <Link href={`/nhom/${group.id}/phan-cong`} className="card" style={{ textDecoration: "none", color: "inherit" }}><div className="muted">Việc chưa xong</div><div className="big">{open.length}</div></Link>
        <Link href={`/nhom/${group.id}/phan-cong`} className="card" style={{ textDecoration: "none", color: "inherit" }}><div className="muted">Trễ hạn</div><div className="big" style={{ color: late.length ? "var(--red)" : undefined }}>{late.length}</div></Link>
        <Link href={`/nhom/${group.id}/phan-cong?cua-toi=1`} className="card" style={{ textDecoration: "none", color: "inherit" }}><div className="muted">Việc của tôi</div><div className="big">{mine.length}</div></Link>
        <Link href={`/nhom/${group.id}/lich-hop`} className="card" style={{ textDecoration: "none", color: "inherit" }}><div className="muted">Cuộc vote giờ họp đang mở</div><div className="big">{openPolls.length}</div></Link>
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>Thành viên</h2>
          <ul className="todo">
            {members.map((m) => (
              <li key={m.user_id}>
                <span style={{ flex: 1 }}>
                  <b>{memberName(m)}</b>{m.user_id === me.id && " (bạn)"}
                  {m.email && <span className="muted"> · {m.email}</span>}
                </span>
                <span className={"tag " + (m.role === "leader" ? "t-hop" : "")}>{m.role === "leader" ? "Trưởng nhóm" : "Thành viên"}</span>
                {leader && m.user_id !== me.id && (
                  <>
                    <button className="btn sm" onClick={() => act(async () => { await groups.setRole(group.id, m.user_id, m.role === "leader" ? "member" : "leader"); await reload(); })}>
                      {m.role === "leader" ? "Bỏ quyền trưởng nhóm" : "Cử làm trưởng nhóm"}
                    </button>
                    <button className="btn sm danger" onClick={() => confirm(`Xóa ${memberName(m)} khỏi nhóm?`) && act(async () => { await groups.removeMember(group.id, m.user_id); await reload(); }, "Đã xóa thành viên.")}>Xóa</button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {!demo && (
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn sm danger" onClick={() => {
                if (leader && leaders.length === 1 && members.length > 1) return setMsg({ ok: false, text: "Bạn là trưởng nhóm duy nhất. Hãy cử người khác làm trưởng nhóm trước khi rời nhóm." });
                if (confirm("Rời khỏi nhóm này?")) act(async () => { await groups.removeMember(group.id, me.id); router.replace("/nhom"); });
              }}>Rời nhóm</button>
            </div>
          )}

          <h2 style={{ marginTop: 18 }}>Mời thêm người</h2>
          {demo ? <div className="muted">Chế độ thử chưa mời được người khác.</div> : (
            <>
              <div className="row">
                <button className="btn sm primary" onClick={() => act(async () => { const i = await groups.createInvite(group.id, null); await load(); await navigator.clipboard.writeText(link(i.code)).catch(() => {}); }, "Đã tạo và chép link mời (dùng được 14 ngày). Dán gửi cho cả nhóm.")}>🔗 Tạo link mời</button>
              </div>
              <form className="row" style={{ marginTop: 8 }} onSubmit={(e) => {
                e.preventDefault();
                const em = email.trim();
                if (!/^\S+@\S+\.\S+$/.test(em)) return setMsg({ ok: false, text: "Email chưa đúng." });
                act(async () => {
                  const i = await groups.createInvite(group.id, em);
                  setEmail("");
                  await load();
                  const note = await groups.notify("invite", i.id);
                  setMsg({ ok: true, text: `Đã mời ${em}. ${note || ""} Người này đăng nhập bằng đúng email đó sẽ thấy lời mời ở trang Nhóm của tôi.` });
                });
              }}>
                <input type="email" style={{ flex: 1 }} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Mời bằng email: ban@gmail.com" />
                <button className="btn sm">Gửi lời mời</button>
              </form>
              {invites.length > 0 && (
                <ul className="todo" style={{ marginTop: 8 }}>
                  {invites.map((i) => (
                    <li key={i.id} style={{ fontSize: 13 }}>
                      <span style={{ flex: 1 }}>{i.email ? <>Mời <b>{i.email}</b></> : "Link mời chung"} <span className="muted">· hết hạn {new Date(i.expires_at).toLocaleDateString("vi-VN")}</span></span>
                      <button className="btn sm" onClick={() => copy(i.code)}>Chép link</button>
                      <button className="btn sm danger" onClick={() => act(async () => { await groups.deleteInvite(i.id); await load(); })}>Xóa</button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="card">
          <h2>Thông tin nhóm</h2>
          {leader ? (
            <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) act(async () => { await groups.updateGroup(group.id, { name: name.trim(), description: desc.trim() }); await reload(); }, "Đã lưu thông tin nhóm."); }}>
              <div className="modal-f" style={{ display: "grid", gap: 6 }}>
                <label className="muted" style={{ fontSize: 12.5 }}>Tên nhóm</label>
                <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                <label className="muted" style={{ fontSize: 12.5 }}>Mô tả (môn học, đề tài…)</label>
                <textarea value={desc} rows={2} onChange={(e) => setDesc(e.target.value)} />
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn sm primary">Lưu</button>
                <span className="spacer" />
                <button type="button" className="btn sm danger" onClick={() => confirm(`Xóa hẳn nhóm “${group.name}” cùng mọi việc và cuộc vote? Không hoàn tác được.`) && act(async () => { await groups.deleteGroup(group.id); router.replace("/nhom"); })}>Xóa nhóm</button>
              </div>
            </form>
          ) : (
            <p>{group.description || <span className="muted">Chưa có mô tả.</span>}<br /><span className="muted" style={{ fontSize: 12.5 }}>Chỉ trưởng nhóm sửa được thông tin nhóm.</span></p>
          )}

          <h2 style={{ marginTop: 18 }}>Lịch họp</h2>
          {openPolls.length === 0 && closed.length === 0 && <div className="muted">Chưa có cuộc vote giờ họp nào.</div>}
          <ul className="todo">
            {openPolls.map((p) => (
              <li key={p.id}><span style={{ flex: 1 }}>🗳 {p.title} <span className="muted">· đang vote</span></span><Link className="btn sm" href={`/nhom/${group.id}/lich-hop?p=${p.id}`}>Vote</Link></li>
            ))}
            {closed.map((p) => (
              <li key={p.id}><span style={{ flex: 1 }}>📅 {p.title}: <b>{slotLabel(p.week_start, p.final_slot!, p.duration_minutes)}</b></span><span className="tag t-hop">Đã chốt</span></li>
            ))}
          </ul>
          <div className="row" style={{ marginTop: 8 }}><Link className="btn sm" href={`/nhom/${group.id}/lich-hop`}>Mở Lịch họp →</Link></div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h2>File sửa gần đây</h2>
        {demo ? <div className="muted">Chế độ thử chưa kết nối được Google Drive.</div>
          : files === null ? <div className="muted">Đang tải…</div>
          : files.length === 0 ? <div className="muted">Nhóm chưa có file nào trên Drive.</div>
          : (
            <ul className="todo">
              {files.slice(0, 6).map((f) => (
                <li key={f.id}>
                  <span style={{ flex: 1 }}>{fileIcon(f.mime_type)} <a href={f.web_view_link} target="_blank" rel="noreferrer">{f.name || "(không tên)"}</a></span>
                  <span className="muted" style={{ fontSize: 12.5 }}>{ago(f.modified_time, Date.now())}{f.last_editor && ` · ${f.last_editor}`}</span>
                </li>
              ))}
            </ul>
          )}
        <div className="row" style={{ marginTop: 8 }}>
          <Link className="btn sm" href={`/nhom/${group.id}/drive`}>Mở Drive nhóm →</Link>
          <Link className="btn sm" href={`/nhom/${group.id}/dong-gop`}>Xem Đóng góp →</Link>
        </div>
      </div>
    </>
  );
}

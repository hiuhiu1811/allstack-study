"use client";

// Drive nhóm: kết nối Google Drive (chỉ quyền drive.file), tạo thư mục nhóm + 4 thư mục con,
// tạo Docs/Sheets/Slides, thêm file có sẵn bằng Google Picker, danh sách file của nhóm.
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider.tsx";
import { useGroup } from "@/components/GroupContext.tsx";
import { ago, DOC_KINDS, fileIcon, folderName, SUBFOLDERS, type DocKind, type FolderKey } from "@/lib/drive.ts";
import { drive, DriveCallError, pickFiles, type DriveState } from "@/lib/drive-client.ts";
import { memberName } from "@/lib/groups.ts";

type Msg = { ok: boolean; text: string } | null;

export default function GroupDrivePage() {
  const { demo } = useAuth();
  const { group, members, me, leader } = useGroup();
  const [st, setSt] = useState<DriveState | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState("");
  const [kind, setKind] = useState<DocKind>("doc");
  const [name, setName] = useState("");
  const [folder, setFolder] = useState<FolderKey>("nhap");
  const [reconnect, setReconnect] = useState(false);
  const back = `/nhom/${group.id}/drive`;

  const load = useCallback(async () => {
    if (demo) return;
    try {
      setSt(await drive.state(group.id));
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }, [demo, group.id]);
  useEffect(() => { load(); }, [load]);

  // Kết quả khi Google chuyển về (?drive=ok hoặc lời báo lỗi)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("drive");
    if (!q) return;
    setMsg(q === "ok" ? { ok: true, text: "Đã kết nối Google Drive." } : { ok: false, text: q });
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const act = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setMsg(null);
    setReconnect(false);
    try {
      const text = await fn();
      if (text) setMsg({ ok: true, text });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      if (e instanceof DriveCallError && e.reconnect) setReconnect(true);
    } finally {
      setBusy("");
    }
  };
  const connect = () => act("connect", () => drive.connect(back));

  if (demo) {
    return (
      <div className="card" style={{ maxWidth: 620 }}>
        <h2>Drive nhóm</h2>
        <p className="muted">Chế độ thử chưa kết nối được Google Drive (cần Supabase và đăng nhập Google). Trang Đóng góp vẫn đếm việc xong đúng hạn / trễ hạn từ bảng Phân công.</p>
      </div>
    );
  }
  if (!st) return <div className="center">{msg ? <div className="err">{msg.text}</div> : "Đang tải Drive nhóm…"}</div>;

  const owner = st.drive ? members.find((m) => m.user_id === st.drive!.owner_id) : undefined;
  const nameOf = (uid: string | null) => memberName(members.find((m) => m.user_id === uid)) || "(đã rời nhóm)";

  return (
    <>
      {msg && <div className={msg.ok ? "ok" : "err"}>{msg.text}{reconnect && <> <button className="btn sm" onClick={connect}>Kết nối Drive lại</button></>}</div>}
      {st.missing.length > 0 && <SetupGuide missing={st.missing} />}

      <div className="grid g2" style={{ marginBottom: 12 }}>
        <div className="card">
          <h2>Thư mục Drive của nhóm</h2>
          {st.drive ? (
            <>
              <p style={{ margin: "0 0 8px" }}>
                📁 <a href={st.drive.link} target="_blank" rel="noreferrer"><b>{st.drive.folder_name || "Thư mục nhóm"}</b></a>
                <span className="muted"> · nằm trong Drive của {owner ? memberName(owner) : "người tạo"}</span>
              </p>
              <ul className="todo">
                {SUBFOLDERS.map((s) => st.drive!.subfolders[s.key] && (
                  <li key={s.key}><a href={`https://drive.google.com/drive/folders/${st.drive!.subfolders[s.key]}`} target="_blank" rel="noreferrer">📂 {s.name}</a></li>
                ))}
              </ul>
              <div style={{ fontSize: 13, margin: "8px 0" }}>
                <b>Quyền sửa thư mục:</b>{" "}
                {members.map((m) => {
                  const ok = m.user_id === st.drive!.owner_id || st.access.includes(m.user_id);
                  return <span key={m.user_id} className={"tag " + (ok ? "t-hoc" : "t-han")} style={{ marginRight: 4 }} title={ok ? "Đã có quyền" : "Chưa có quyền: bấm Đồng bộ quyền thành viên"}>{ok ? "✓" : "✗"} {memberName(m)}</span>;
                })}
              </div>
              <p className="muted" style={{ fontSize: 12.5 }}>
                Thành viên vào nhóm được tự cấp quyền chỉnh sửa thư mục này (theo email đăng nhập AllStack), rời nhóm thì tự mất quyền.
              </p>
              <button className="btn sm" disabled={!!busy} onClick={() => act("sync", async () => {
                const r = await drive.sync(group.id);
                return r.errors.length ? `Đồng bộ xong một phần. Lỗi: ${r.errors.join("; ")}` : `Đã đồng bộ quyền (cấp ${r.granted}, thu hồi ${r.revoked}).`;
              })}>{busy === "sync" ? "Đang đồng bộ…" : "Đồng bộ quyền thành viên"}</button>
            </>
          ) : leader ? (
            <>
              <p className="muted">Nhóm chưa có thư mục Drive. Bấm nút dưới để tạo thư mục “AllStack - {group.name}” trong Drive của bạn, kèm 4 thư mục con: {SUBFOLDERS.map((s) => s.name).join(", ")}.</p>
              {st.me.connected
                ? <button className="btn primary" disabled={!!busy || !st.configured} onClick={() => act("folder", async () => {
                  const r = await drive.createFolder(group.id);
                  return `Đã tạo thư mục Drive và cấp quyền cho ${r.granted} thành viên.` + (r.errors.length ? ` Chưa cấp được: ${r.errors.join("; ")}` : "");
                })}>{busy === "folder" ? "Đang tạo…" : "📁 Tạo thư mục Drive"}</button>
                : <p>Trước hết hãy bấm <b>Kết nối Drive</b> ở ô bên cạnh.</p>}
            </>
          ) : (
            <p className="muted">Nhóm chưa có thư mục Drive. Nhờ trưởng nhóm vào trang này bấm “Tạo thư mục Drive”.</p>
          )}
        </div>

        <div className="card">
          <h2>Google Drive của bạn</h2>
          {st.me.connected ? (
            <>
              <p style={{ margin: "0 0 8px" }}>✅ Đã kết nối{st.me.email && <> với <b>{st.me.email}</b></>}.</p>
              <p className="muted" style={{ fontSize: 12.5 }}>Web chỉ xin quyền <b>drive.file</b>: chỉ thấy file do web tạo hoặc do bạn tự chọn qua web, không đọc được các file khác trong Drive của bạn.</p>
              <button className="btn sm danger" disabled={!!busy} onClick={() => confirm("Ngắt kết nối Google Drive?" + (st.drive?.owner_id === me.id ? " Thư mục nhóm nằm trong Drive của bạn, ngắt kết nối thì cả nhóm không tạo tài liệu mới được cho tới khi bạn kết nối lại." : "")) && act("off", async () => { await drive.disconnect(); return "Đã ngắt kết nối Drive."; })}>Ngắt kết nối</button>
            </>
          ) : (
            <>
              <p className="muted">
                {leader && !st.drive ? "Trưởng nhóm cần kết nối Drive để tạo thư mục nhóm." : "Kết nối Drive khi bạn muốn thêm file có sẵn trong Drive của mình vào nhóm."}
                {" "}Google sẽ hỏi bạn có cho phép không, bấm <b>Cho phép</b> (tích cả ô về Google Drive nếu có).
              </p>
              <button className="btn primary" disabled={!!busy || !st.configured} onClick={connect}>{busy === "connect" ? "Đang mở Google…" : "🔗 Kết nối Drive"}</button>
            </>
          )}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 12 }}>
        <h2>Thêm tài liệu</h2>
        <form className="row" onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return setMsg({ ok: false, text: "Đặt tên cho tài liệu." });
          // Mở sẵn tab mới ngay lúc bấm (trình duyệt chặn tab mở sau khi chờ mạng)
          const tab = window.open("about:blank", "_blank");
          act("doc", async () => {
            try {
              const { file } = await drive.createDoc(group.id, kind, name.trim(), folder);
              setName("");
              if (tab && file.web_view_link) tab.location.href = file.web_view_link;
              else tab?.close();
              return `Đã tạo “${file.name}” trong thư mục ${folderName(folder)}.`;
            } catch (err) {
              tab?.close();
              throw err;
            }
          });
        }}>
          <select value={kind} onChange={(e) => setKind(e.target.value as DocKind)}>
            {(Object.keys(DOC_KINDS) as DocKind[]).map((k) => <option key={k} value={k}>{DOC_KINDS[k].icon} {DOC_KINDS[k].label}</option>)}
          </select>
          <input style={{ flex: 1, minWidth: 180 }} value={name} maxLength={150} onChange={(e) => setName(e.target.value)} placeholder="Tên tài liệu, ví dụ: Báo cáo nhóm - bản nháp 1" />
          <select value={folder} onChange={(e) => setFolder(e.target.value as FolderKey)} title="Thư mục con">
            {SUBFOLDERS.map((s) => <option key={s.key} value={s.key}>📂 {s.name}</option>)}
          </select>
          <button className="btn primary" disabled={!!busy || !st.drive}>{busy === "doc" ? "Đang tạo…" : "+ Tạo tài liệu mới"}</button>
        </form>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" disabled={!!busy || !st.configured} onClick={() => {
            if (!st.me.connected) return setMsg({ ok: false, text: "Bạn cần bấm “Kết nối Drive” trước để chọn file trong Drive của mình." });
            if (!st.pickerReady) return setMsg({ ok: false, text: "Web chưa có NEXT_PUBLIC_GOOGLE_API_KEY nên chưa mở được hộp chọn file Drive." });
            act("pick", async () => {
              const ids = await pickFiles(st.drive?.folder_id);
              if (!ids.length) return;
              const r = await drive.addFiles(group.id, ids);
              return `Đã thêm ${r.added.length} file.` + (r.errors.length ? ` Lỗi: ${r.errors.join("; ")}` : "");
            });
          }}>{busy === "pick" ? "Đang mở…" : "📎 Thêm file từ Drive"}</button>
          <span className="muted" style={{ fontSize: 12.5 }}>
            {!st.drive && "Tạo tài liệu mới cần thư mục Drive của nhóm. "}
            File chọn từ Drive giữ nguyên quyền chia sẻ cũ: nếu bạn bè chưa mở được, hãy chia sẻ file đó hoặc kéo nó vào thư mục nhóm.
          </span>
        </div>
      </div>

      <div className="card">
        <h2>File của nhóm ({st.files.length})</h2>
        {st.files.length === 0 ? <div className="muted">Chưa có file nào. Tạo tài liệu mới hoặc thêm file từ Drive ở trên.</div> : (
          <div style={{ overflowX: "auto" }}>
            <table className="t">
              <thead><tr><th>Tên</th><th>Thư mục</th><th>Người thêm</th><th>Sửa gần nhất</th><th /></tr></thead>
              <tbody>
                {st.files.map((f) => (
                  <tr key={f.id}>
                    <td>{fileIcon(f.mime_type)} <a href={f.web_view_link} target="_blank" rel="noreferrer">{f.name || "(không tên)"}</a></td>
                    <td className="muted">{folderName(f.folder_key) || "Chọn từ Drive"}</td>
                    <td>{nameOf(f.added_by)}</td>
                    <td className="muted">{ago(f.modified_time, Date.now())}{f.last_editor && ` · ${f.last_editor}`}</td>
                    <td style={{ textAlign: "right" }}>
                      {(leader || f.added_by === me.id) && (
                        <button className="btn sm danger" disabled={!!busy} title="Chỉ bỏ khỏi danh sách nhóm, file trong Drive vẫn còn"
                          onClick={() => confirm(`Bỏ “${f.name}” khỏi danh sách nhóm? (File trong Drive vẫn còn.)`) && act("rm", async () => { await drive.removeFile(group.id, f.id); return "Đã bỏ khỏi danh sách."; })}>Bỏ</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>Thời gian “Sửa gần nhất” được cập nhật khi trang Đóng góp lấy số liệu mới (mỗi ngày một lần hoặc khi bấm Làm mới).</p>
      </div>
    </>
  );
}

// Hướng dẫn cài đặt hiện ngay trên trang khi máy chủ còn thiếu biến môi trường
function SetupGuide({ missing }: { missing: string[] }) {
  const origin = typeof window === "undefined" ? "https://allstack-study.vercel.app" : window.location.origin;
  return (
    <div className="card" style={{ marginBottom: 12, borderColor: "#e0c200" }}>
      <h2>Cần cài đặt Google Drive cho web (chủ web làm một lần)</h2>
      <p>Máy chủ còn thiếu: {missing.map((k) => <code key={k} style={{ marginRight: 6 }}>{k}</code>)}</p>
      <ol style={{ paddingLeft: 20, lineHeight: 1.6, margin: 0 }}>
        <li>Mở <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noreferrer">Google Drive API</a> và <a href="https://console.cloud.google.com/apis/library/picker.googleapis.com" target="_blank" rel="noreferrer">Google Picker API</a> (chọn đúng dự án dùng cho đăng nhập Google), bấm <b>Enable</b> ở từng trang.</li>
        <li>Mở <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Credentials</a>, bấm vào OAuth 2.0 Client ID loại Web (client đang dùng cho đăng nhập). Ở <b>Authorized redirect URIs</b> bấm <b>Add URI</b>, dán <code>{origin}/api/drive/callback</code>, bấm <b>Save</b>. Chép <b>Client ID</b> và <b>Client secret</b> ở cột bên phải.</li>
        <li>Vẫn ở Credentials: <b>Create credentials &gt; API key</b>, chép key. (Nên bấm vào key: Websites = <code>{origin}/*</code>, API restrictions = Google Picker API.)</li>
        <li>Mở <a href="https://console.cloud.google.com/auth/scopes" target="_blank" rel="noreferrer">Data access</a> (màn hình đồng ý): <b>Add or remove scopes</b>, tích <code>.../auth/drive.file</code>, <b>Update</b>, <b>Save</b>. Ở <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">Audience</a>: thêm email người thử vào <b>Test users</b> (hoặc bấm <b>Publish app</b>).</li>
        {missing.includes("SUPABASE_SERVICE_ROLE_KEY") && <li>Supabase &gt; <b>Project Settings &gt; API Keys</b>: chép khóa <b>service_role</b> (bấm Reveal). Khóa này cũng cần thêm vào Vercel ở bước sau với tên <code>SUPABASE_SERVICE_ROLE_KEY</code>.</li>}
        <li>Vercel &gt; dự án allstack-study &gt; <b>Settings &gt; Environment Variables</b>: thêm <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, <code>NEXT_PUBLIC_GOOGLE_API_KEY</code> (tích cả Production và Preview), bấm <b>Save</b>.</li>
        <li>Vercel &gt; <b>Deployments</b> &gt; bấm ⋯ ở bản trên cùng &gt; <b>Redeploy</b>. Chờ xong (khoảng 1–2 phút) rồi tải lại trang này.</li>
      </ol>
    </div>
  );
}

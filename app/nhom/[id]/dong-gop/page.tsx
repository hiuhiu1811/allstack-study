"use client";

// Đóng góp: bảng theo từng thành viên (file đã thêm, số lần sửa file, việc xong đúng hạn / trễ, lần hoạt động gần nhất).
// Số lần sửa lấy từ lịch sử phiên bản của Google Drive, lưu lại và chỉ lấy mới mỗi ngày một lần hoặc khi bấm Làm mới.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider.tsx";
import { useGroup } from "@/components/GroupContext.tsx";
import { ymd } from "@/lib/dates.ts";
import { ago, contributionRows, type ContribData, type GroupFile } from "@/lib/drive.ts";
import { drive } from "@/lib/drive-client.ts";
import { groups } from "@/lib/group-store.ts";
import type { GroupTask } from "@/lib/groups.ts";
import { DEFAULT_TZ } from "@/lib/tz.ts";

export default function ContributionPage() {
  const { demo } = useAuth();
  const { group, members, me } = useGroup();
  const [tasks, setTasks] = useState<GroupTask[]>([]);
  const [files, setFiles] = useState<GroupFile[]>([]);
  const [data, setData] = useState<ContribData | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async (force = false) => {
    setBusy(true);
    setMsg(null);
    try {
      const t = await groups.listTasks(group.id).catch(() => [] as GroupTask[]);
      setTasks(t);
      if (!demo) {
        // Lấy số liệu (máy chủ tự quyết có gọi Google hay dùng số đã lưu), rồi danh sách file đã cập nhật
        const c = await drive.contrib(group.id, force);
        const s = await drive.state(group.id);
        setData(c.data);
        setAt(c.refreshed_at);
        setFiles(s.files);
        if (c.note) setMsg({ ok: true, text: c.note });
        else if (force && c.fresh) setMsg({ ok: true, text: "Đã lấy số liệu mới từ Google Drive." });
        if (c.data?.failed?.length) setMsg({ ok: false, text: `Chưa đọc được lịch sử sửa của ${c.data.failed.length} file (file đã bị xóa, hoặc kết nối Drive của người thêm file đã hết hạn).` });
      }
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
      setLoaded(true);
    }
  }, [demo, group.id]);
  useEffect(() => { load(); }, [load]);

  const tz = DEFAULT_TZ;
  const { rows, others } = contributionRows(members, files, data, tasks, tz, ymd(new Date()));
  const now = Date.now();

  return (
    <>
      <div className="note">
        <b>Chỉ để tham khảo.</b> Google Docs gộp nhiều lần gõ liên tiếp thành một phiên bản, nên “số lần sửa” là con số gần đúng.
        Số lần sửa đo <b>số lượng</b>, không đo <b>chất lượng</b> đóng góp. Chỉ tính các file nằm trong danh sách file của nhóm.
      </div>
      {msg && <div className={msg.ok ? "ok" : "err"}>{msg.text}</div>}
      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Đóng góp của từng thành viên</h2>
          <span className="spacer" />
          {!demo && <span className="muted" style={{ fontSize: 12.5 }}>Số liệu Drive: {ago(at, now)}</span>}
          <button className="btn sm" disabled={busy} onClick={() => load(true)}>{busy ? "Đang lấy…" : "↻ Làm mới"}</button>
        </div>
        {!loaded ? <div className="muted">Đang tải…</div> : (
          <div style={{ overflowX: "auto" }}>
            <table className="t">
              <thead>
                <tr>
                  <th>Thành viên</th>
                  <th title="File tạo mới hoặc thêm từ Drive qua trang Drive nhóm">File đã thêm</th>
                  <th title="Số phiên bản Google Drive ghi nhận là người này sửa">Số lần sửa file</th>
                  <th>Việc xong đúng hạn</th>
                  <th>Việc xong trễ hạn</th>
                  <th>Đang trễ hạn</th>
                  <th>Hoạt động gần nhất</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.user_id}>
                    <td><b>{r.name}</b>{r.user_id === me.id && " (bạn)"}</td>
                    <td>{r.filesAdded}</td>
                    <td>{demo ? <span className="muted">-</span> : r.edits}</td>
                    <td>{r.onTime}</td>
                    <td style={{ color: r.lateDone ? "var(--orange)" : undefined }}>{r.lateDone}</td>
                    <td style={{ color: r.overdue ? "var(--red)" : undefined }}>{r.overdue}</td>
                    <td className="muted">{r.lastActive ? `${ago(r.lastActive, now)} (${new Date(r.lastActive).toLocaleDateString("vi-VN")})` : "chưa có"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>
          {others > 0 && <>Có {others} lần sửa của người ngoài nhóm hoặc Google không cho biết là ai. </>}
          “Đúng hạn” tính theo ngày bấm Xong ở trang <Link href={`/nhom/${group.id}/phan-cong`}>Phân công</Link> so với hạn (việc không có hạn tính là đúng hạn).
          {" "}Số lần sửa tự lấy lại mỗi ngày một lần; bấm Làm mới để lấy ngay (tối đa 5 phút một lần).
          {demo && " Chế độ thử không đọc được Google Drive nên chỉ có số việc."}
          {!demo && files.length === 0 && <> Nhóm chưa có file nào: vào <Link href={`/nhom/${group.id}/drive`}>Drive nhóm</Link> để tạo hoặc thêm file.</>}
        </p>
      </div>
    </>
  );
}

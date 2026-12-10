"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useGroup } from "@/components/GroupContext.tsx";
import { formatVN, ymd } from "@/lib/dates.ts";
import { groups } from "@/lib/group-store.ts";
import {
  DEFAULT_REMIND, isLate, memberName, REMIND_LABEL, STATUS_LABEL,
  type GroupTask, type RemindPlan, type TaskStatus,
} from "@/lib/groups.ts";

type Field = "title" | "assignee_id" | "assigned_on" | "due_date" | "status" | "remind";
const STATUS_CLASS: Record<TaskStatus, string> = { todo: "", doing: "t-hop", done: "t-hoc" };
const short = (d: string | null) => (d ? formatVN(d).replace(/^[^,]+, /, "").replace(/\/\d{4}$/, "") : "");

export default function TasksPage() {
  return <Suspense><Tasks /></Suspense>;
}

function Tasks() {
  const { group, members, me } = useGroup();
  const params = useSearchParams();
  const [tasks, setTasks] = useState<GroupTask[] | null>(null);
  const [mineOnly, setMineOnly] = useState(params.get("cua-toi") === "1");
  const [edit, setEdit] = useState<{ id: string; field: Field } | null>(null);
  const [draft, setDraft] = useState<string | null>(null); // dòng mới đang gõ ở đầu bảng
  const [err, setErr] = useState("");
  const [toast, setToast] = useState<{ text: string; undo?: () => Promise<void> } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const today = ymd(new Date());

  const load = useCallback(async () => {
    try {
      setTasks(await groups.listTasks(group.id));
      setErr("");
    } catch (e) {
      setErr("Chưa tải được việc: " + (e as Error).message);
    }
  }, [group.id]);
  useEffect(() => { load(); }, [load]);

  const showToast = (text: string, undo?: () => Promise<void>) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = setTimeout(() => setToast(null), 10_000);
  };

  const save = async (t: GroupTask, patch: Partial<GroupTask>) => {
    setEdit(null);
    const changed = Object.entries(patch).some(([k, v]) => t[k as keyof GroupTask] !== v);
    if (!changed) return;
    setTasks((list) => list?.map((x) => (x.id === t.id ? { ...x, ...patch } : x)) ?? null);
    try {
      await groups.updateTask(t.id, patch);
    } catch (e) {
      setErr("Chưa lưu được: " + (e as Error).message);
      load();
    }
  };

  const addDraft = async (title: string) => {
    if (saving.current) return;
    if (!title.trim()) { setDraft(null); return; }
    saving.current = true;
    try {
      const t = await groups.addTask(group.id, { title: title.trim(), assigned_on: today, remind: DEFAULT_REMIND, ...(mineOnly ? { assignee_id: me.id } : {}) });
      setTasks((list) => [t, ...(list ?? [])]);
      setDraft(null);
      setEdit({ id: t.id, field: "assignee_id" }); // gõ xong tên việc thì chọn luôn người làm
    } catch (e) {
      setErr("Chưa thêm được việc: " + (e as Error).message);
    } finally {
      saving.current = false;
    }
  };

  const remove = async (t: GroupTask) => {
    setTasks((list) => list?.filter((x) => x.id !== t.id) ?? null);
    try {
      await groups.deleteTask(t.id);
      showToast(`Đã xóa “${t.title || "việc"}”`, async () => { await groups.restoreTask(t); await load(); });
    } catch (e) {
      setErr("Chưa xóa được: " + (e as Error).message);
      load();
    }
  };

  const byId = new Map(members.map((m) => [m.user_id, m]));
  const shown = (tasks ?? []).filter((t) => !mineOnly || t.assignee_id === me.id);
  const isEd = (t: GroupTask, f: Field) => edit?.id === t.id && edit.field === f;
  const cell = (t: GroupTask, f: Field) => ({ className: "cell" + (isEd(t, f) ? " editing" : ""), onClick: () => !isEd(t, f) && setEdit({ id: t.id, field: f }) });
  const keys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
    if (e.key === "Escape") setEdit(null);
  };

  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className="btn primary" onClick={() => { setDraft(""); setEdit(null); }} disabled={draft !== null}>+ Thêm việc</button>
        <label className="row" style={{ gap: 4 }}>
          <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Việc của tôi
        </label>
        <span className="spacer" />
        <span className="muted" style={{ fontSize: 12.5 }}>Bấm vào ô nào để sửa ô đó, rời ô là tự lưu. Nhắc gửi lúc 7h sáng qua email/Telegram.</span>
      </div>
      {err && <div className="err">{err}</div>}
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="t tasks">
          <thead>
            <tr><th style={{ minWidth: 220 }}>Việc</th><th>Người làm</th><th>Ngày giao</th><th>Hạn</th><th>Trạng thái</th><th>Nhắc</th><th /></tr>
          </thead>
          <tbody>
            {draft !== null && (
              <tr>
                <td className="cell editing" colSpan={7}>
                  <input autoFocus value={draft} placeholder="Gõ tên việc rồi nhấn Enter (Esc để bỏ)" style={{ width: "100%" }}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") addDraft(draft); if (e.key === "Escape") setDraft(null); }}
                    onBlur={() => addDraft(draft)} />
                </td>
              </tr>
            )}
            {tasks === null && <tr><td colSpan={7} className="muted">Đang tải…</td></tr>}
            {tasks !== null && shown.length === 0 && draft === null && (
              <tr><td colSpan={7} className="muted">{mineOnly ? "Bạn chưa được giao việc nào." : "Chưa có việc nào. Bấm “+ Thêm việc” để bắt đầu phân công."}</td></tr>
            )}
            {shown.map((t) => {
              const late = isLate(t, today);
              return (
                <tr key={t.id} className={late ? "late" : ""}>
                  <td {...cell(t, "title")}>
                    {isEd(t, "title")
                      ? <input autoFocus defaultValue={t.title} style={{ width: "100%" }} onKeyDown={keys} onBlur={(e) => save(t, { title: e.target.value.trim() })} />
                      : <span className={t.status === "done" ? "done-txt" : ""}>{t.title || <span className="muted">(chưa đặt tên)</span>}</span>}
                  </td>
                  <td {...cell(t, "assignee_id")}>
                    {isEd(t, "assignee_id") ? (
                      <select autoFocus defaultValue={t.assignee_id ?? ""} onChange={(e) => save(t, { assignee_id: e.target.value || null })} onBlur={() => setEdit(null)}>
                        <option value="">Chưa giao</option>
                        {members.map((m) => <option key={m.user_id} value={m.user_id}>{memberName(m)}{m.user_id === me.id ? " (bạn)" : ""}</option>)}
                      </select>
                    ) : t.assignee_id ? memberName(byId.get(t.assignee_id)) : <span className="muted">Chưa giao</span>}
                  </td>
                  <td {...cell(t, "assigned_on")}>
                    {isEd(t, "assigned_on")
                      ? <input type="date" autoFocus defaultValue={t.assigned_on} onKeyDown={keys} onBlur={(e) => save(t, { assigned_on: e.target.value || t.assigned_on })} />
                      : short(t.assigned_on)}
                  </td>
                  <td {...cell(t, "due_date")}>
                    {isEd(t, "due_date")
                      ? <input type="date" autoFocus defaultValue={t.due_date ?? ""} onKeyDown={keys} onBlur={(e) => save(t, { due_date: e.target.value || null })} />
                      : t.due_date ? <span style={late ? { color: "var(--red)", fontWeight: 600 } : undefined}>{short(t.due_date)}</span> : <span className="muted">Chưa có</span>}
                  </td>
                  <td {...cell(t, "status")}>
                    {isEd(t, "status") ? (
                      <select autoFocus defaultValue={t.status} onChange={(e) => save(t, { status: e.target.value as TaskStatus })} onBlur={() => setEdit(null)}>
                        {(Object.keys(STATUS_LABEL) as TaskStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                      </select>
                    ) : (
                      <>
                        <span className={"tag " + STATUS_CLASS[t.status]}>{STATUS_LABEL[t.status]}</span>
                        {late && <span className="tag t-late" style={{ marginLeft: 4 }}>Trễ hạn</span>}
                      </>
                    )}
                  </td>
                  <td {...cell(t, "remind")}>
                    {isEd(t, "remind") ? (
                      <select autoFocus defaultValue={t.remind} onChange={(e) => save(t, { remind: e.target.value as RemindPlan })} onBlur={() => setEdit(null)}>
                        {(Object.keys(REMIND_LABEL) as RemindPlan[]).map((r) => <option key={r} value={r}>{REMIND_LABEL[r]}</option>)}
                      </select>
                    ) : <span className="muted" style={{ fontSize: 12.5 }}>{REMIND_LABEL[t.remind]}</span>}
                  </td>
                  <td><button className="btn sm danger" title="Xóa việc" onClick={() => remove(t)}>✕</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: 12.5 }}>
        Việc quá hạn mà chưa “Xong” hiện <span className="tag t-late">Trễ hạn</span> và hệ thống báo cho cả người làm lẫn trưởng nhóm.
        Việc được giao cho bạn cũng hiện trong Lịch và trang Hôm nay.
      </p>
      <div className={"toast" + (toast ? " open" : "")}>
        <span>{toast?.text}</span>
        {toast?.undo && <button onClick={async () => { const u = toast.undo!; setToast(null); await u(); }}>Hoàn tác</button>}
      </div>
    </>
  );
}

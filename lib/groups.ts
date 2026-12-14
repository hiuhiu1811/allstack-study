// Logic thuần của phần Nhóm (không đụng mạng/cơ sở dữ liệu) để dễ kiểm thử:
// trễ hạn, lịch nhắc hạn việc, xếp hạng khung giờ họp, đổi ô giờ <-> thời điểm.

import { addDays, diffDays, formatVN, pad, WEEKDAY_SHORT } from "./dates.ts";
import { dateIn, zonedToIso } from "./tz.ts";

// ---------------- Kiểu dữ liệu ----------------
export type Role = "leader" | "member";
export type TaskStatus = "todo" | "doing" | "done";
export type RemindPlan = "none" | "3d" | "1d" | "morning" | "1d_morning";
export type VoteLevel = "free" | "maybe";

export interface Group {
  id: string;
  name: string;
  description: string;
  owner_id?: string;
  created_at?: string;
}
export interface GroupWithRole extends Group {
  role: Role;
  member_count?: number;
}
export interface Member {
  group_id: string;
  user_id: string;
  role: Role;
  display_name: string;
  email: string;
  joined_at?: string;
}
export interface Invite {
  id: string;
  group_id: string;
  code: string;
  email: string | null;
  created_by?: string;
  expires_at: string;
  created_at?: string;
}
export interface GroupTask {
  id: string;
  group_id: string;
  title: string;
  assignee_id: string | null;
  assigned_on: string; // YYYY-MM-DD
  due_date: string | null; // YYYY-MM-DD
  status: TaskStatus;
  remind: RemindPlan;
  done_at?: string | null; // lúc đánh dấu Xong (máy chủ tự ghi, xem supabase/07-drive.sql)
  created_by?: string;
  created_at?: string;
}
export interface Poll {
  id: string;
  group_id: string;
  title: string;
  week_start: string; // Thứ 2, YYYY-MM-DD
  day_start: number;
  day_end: number;
  duration_minutes: number;
  tz: string;
  location: string;
  status: "open" | "closed";
  final_slot: number | null;
  created_by?: string;
  created_at?: string;
}
export interface Vote {
  poll_id: string;
  user_id: string;
  slot: number; // ngày (0 = Thứ 2) * 24 + giờ
  level: VoteLevel;
}
export interface BusyRange {
  user_id: string;
  start_at: string;
  end_at: string;
}

export const STATUS_LABEL: Record<TaskStatus, string> = { todo: "Chưa làm", doing: "Đang làm", done: "Xong" };
export const REMIND_LABEL: Record<RemindPlan, string> = {
  none: "Không nhắc",
  "3d": "3 ngày trước",
  "1d": "1 ngày trước",
  morning: "Sáng ngày hạn",
  "1d_morning": "1 ngày trước + sáng ngày hạn",
};
export const DEFAULT_REMIND: RemindPlan = "1d_morning";
/** Giờ gửi nhắc hạn việc (theo múi giờ người nhận). */
export const REMIND_HOUR = "07:00";

export function memberName(m: Pick<Member, "display_name" | "email"> | undefined): string {
  if (!m) return "Người đã rời nhóm";
  return m.display_name || m.email.split("@")[0] || "Thành viên";
}

// ---------------- Việc nhóm: trễ hạn và nhắc hạn ----------------
/** Quá hạn mà chưa Xong (today là ngày hôm nay YYYY-MM-DD). */
export function isLate(t: Pick<GroupTask, "due_date" | "status">, today: string): boolean {
  return !!t.due_date && t.status !== "done" && t.due_date < today;
}

/** Các mốc nhắc của một kiểu nhắc: số ngày trước hạn (0 = sáng ngày hạn). */
export function remindOffsets(plan: RemindPlan): number[] {
  switch (plan) {
    case "3d": return [3];
    case "1d": return [1];
    case "morning": return [0];
    case "1d_morning": return [1, 0];
    default: return [];
  }
}

export interface TaskReminder {
  /** Khóa chống gửi trùng (ghi vào reminder_log.ref) */
  ref: string;
  daysBefore: number;
}

/**
 * Mốc nhắc cần gửi ngay: đã tới 7h sáng của ngày nhắc và hôm nay vẫn là ngày đó (lỡ lượt quét vẫn gửi bù trong ngày).
 * Việc đã Xong, chưa có người làm hoặc chưa có hạn thì không nhắc.
 */
export function dueTaskReminders(
  t: Pick<GroupTask, "id" | "due_date" | "status" | "remind" | "assignee_id">,
  tz: string,
  nowMs: number,
): TaskReminder[] {
  if (!t.due_date || !t.assignee_id || t.status === "done") return [];
  const today = dateIn(nowMs, tz);
  return remindOffsets(t.remind)
    .filter((n) => {
      const day = addDays(t.due_date!, -n);
      return day === today && new Date(zonedToIso(day, REMIND_HOUR, tz)).getTime() <= nowMs;
    })
    .map((n) => ({ ref: `${t.id}|${n}|${t.due_date}`, daysBefore: n }));
}

/** Báo trễ hạn: từ 7h sáng ngày sau hạn trở đi, nếu việc vẫn chưa Xong. */
export function lateNoticeDue(t: Pick<GroupTask, "due_date" | "status">, tz: string, nowMs: number): boolean {
  if (!t.due_date || t.status === "done") return false;
  return new Date(zonedToIso(addDays(t.due_date, 1), REMIND_HOUR, tz)).getTime() <= nowMs;
}

function whenText(due: string, today: string): string {
  const n = diffDays(today, due);
  if (n === 0) return "hôm nay";
  if (n === 1) return "ngày mai";
  if (n > 1) return `còn ${n} ngày`;
  return `trễ ${-n} ngày`;
}

export function taskReminderText(t: Pick<GroupTask, "title" | "due_date">, groupName: string, today: string): string {
  return `📌 Nhắc việc nhóm “${t.title || "(chưa đặt tên)"}” (nhóm ${groupName})\nHạn: ${formatVN(t.due_date!)} (${whenText(t.due_date!, today)}).`;
}

export function lateText(t: Pick<GroupTask, "title" | "due_date">, groupName: string, assignee: string, forLeader: boolean): string {
  const who = forLeader ? `${assignee} chưa xong việc` : "Bạn chưa xong việc";
  return `🔴 Trễ hạn: ${who} “${t.title || "(chưa đặt tên)"}” của nhóm ${groupName}. Hạn là ${formatVN(t.due_date!)}.`;
}

/** Danh sách việc được giao cho lệnh /viec của bot. */
export function tasksText(tasks: (Pick<GroupTask, "title" | "due_date" | "status"> & { group_name: string })[], today: string): string {
  const open = tasks.filter((t) => t.status !== "done");
  if (!open.length) return "Bạn không có việc nhóm nào đang chờ 🎉";
  const sorted = [...open].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  return "Việc nhóm được giao cho bạn:\n\n" + sorted.map((t) => {
    const due = t.due_date ? `hạn ${formatVN(t.due_date).replace(/^[^,]+, /, "")} (${whenText(t.due_date, today)})` : "chưa có hạn";
    return `${isLate(t, today) ? "🔴" : t.status === "doing" ? "🟡" : "⚪"} ${t.title || "(chưa đặt tên)"} · ${t.group_name} · ${due}${isLate(t, today) ? " · TRỄ HẠN" : ""}`;
  }).join("\n");
}

// ---------------- Vote giờ họp ----------------
export const slotOf = (day: number, hour: number) => day * 24 + hour;
export const dayOfSlot = (slot: number) => Math.floor(slot / 24);
export const hourOfSlot = (slot: number) => slot % 24;

/** Thời điểm bắt đầu (ISO) của một ô giờ trong tuần, theo múi giờ của cuộc vote. */
export function slotStartIso(weekStart: string, slot: number, tz: string): string {
  return zonedToIso(addDays(weekStart, dayOfSlot(slot)), `${pad(hourOfSlot(slot))}:00`, tz);
}

/** "T3 14:00–15:30" */
export function slotLabel(weekStart: string, slot: number, minutes: number): string {
  const d = dayOfSlot(slot);
  const date = addDays(weekStart, d).slice(5).split("-").reverse().join("/");
  const start = hourOfSlot(slot) * 60;
  const end = start + minutes;
  const hm = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
  return `${WEEKDAY_SHORT[d]} ${date} ${hm(start)}–${hm(end)}`;
}

/** Đổi các khoảng bận trên lịch thành tập ô giờ bận của từng người (chỉ trong tuần của cuộc vote). */
export function busySlots(ranges: BusyRange[], weekStart: string, tz: string): Map<string, Set<number>> {
  const starts = Array.from({ length: 169 }, (_, i) =>
    i < 168 ? new Date(slotStartIso(weekStart, i, tz)).getTime() : new Date(zonedToIso(addDays(weekStart, 7), null, tz)).getTime(),
  );
  const out = new Map<string, Set<number>>();
  for (const r of ranges) {
    const s = new Date(r.start_at).getTime();
    const e = Math.max(new Date(r.end_at).getTime(), s + 1);
    for (let i = 0; i < 168; i++) {
      if (starts[i] < e && s < starts[i + 1]) {
        if (!out.has(r.user_id)) out.set(r.user_id, new Set());
        out.get(r.user_id)!.add(i);
      }
    }
  }
  return out;
}

export interface Window {
  start: number; // ô bắt đầu
  free: string[]; // user_id rảnh cả khung
  maybe: string[]; // có thể (có ô "Có thể", không ô nào không vote)
  busy: string[]; // đã vote nhưng không rảnh khung này (hoặc lịch bận)
  noVote: string[]; // chưa vote ô nào
}

/** Số ô 1 tiếng mà một buổi họp chiếm. */
export const slotsNeeded = (minutes: number) => Math.max(1, Math.ceil(minutes / 60));

/**
 * Xếp hạng các khung giờ họp: nhiều người Rảnh nhất lên đầu, rồi đến nhiều người Có thể, rồi giờ sớm hơn.
 * Mỗi khung dài bằng độ dài buổi họp, nằm trọn trong một ngày và trong khung giờ hiển thị.
 */
export function rankWindows(
  poll: Pick<Poll, "day_start" | "day_end" | "duration_minutes">,
  votes: Pick<Vote, "user_id" | "slot" | "level">[],
  memberIds: string[],
  busy: Map<string, Set<number>> = new Map(),
  limit = 10,
): Window[] {
  const len = slotsNeeded(poll.duration_minutes);
  const byUser = new Map<string, Map<number, VoteLevel>>();
  for (const v of votes) {
    if (!byUser.has(v.user_id)) byUser.set(v.user_id, new Map());
    byUser.get(v.user_id)!.set(v.slot, v.level);
  }
  const out: Window[] = [];
  for (let d = 0; d < 7; d++) {
    for (let h = poll.day_start; h + len <= poll.day_end; h++) {
      const w: Window = { start: slotOf(d, h), free: [], maybe: [], busy: [], noVote: [] };
      for (const u of memberIds) {
        const mine = byUser.get(u);
        if (!mine || mine.size === 0) {
          // Chưa vote: nếu lịch bận thì ghi là bận, không thì "chưa vote"
          const b = busy.get(u);
          let clash = false;
          for (let k = 0; k < len; k++) if (b?.has(w.start + k)) clash = true;
          (clash ? w.busy : w.noVote).push(u);
          continue;
        }
        let allFree = true;
        let ok = true;
        for (let k = 0; k < len; k++) {
          const lv = mine.get(w.start + k);
          if (lv !== "free") allFree = false;
          if (!lv) ok = false;
        }
        (allFree ? w.free : ok ? w.maybe : w.busy).push(u);
      }
      if (w.free.length || w.maybe.length) out.push(w);
    }
  }
  out.sort((a, b) => b.free.length - a.free.length || b.maybe.length - a.maybe.length || a.start - b.start);
  return out.slice(0, limit);
}

/** Số người Rảnh / Có thể ở từng ô (cho chế độ "Xem cả nhóm"). */
export function heat(votes: Pick<Vote, "slot" | "level">[]): Map<number, { free: number; maybe: number }> {
  const m = new Map<number, { free: number; maybe: number }>();
  for (const v of votes) {
    const c = m.get(v.slot) ?? { free: 0, maybe: 0 };
    c[v.level]++;
    m.set(v.slot, c);
  }
  return m;
}

/** Thứ 2 của tuần chứa ngày d. */
export function mondayOf(d: string): string {
  const day = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();
  return addDays(d, -((day + 6) % 7));
}

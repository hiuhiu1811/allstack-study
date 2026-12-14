// Logic thuần của phần Drive nhóm và thống kê Đóng góp (không đụng mạng/cơ sở dữ liệu) để dễ kiểm thử.
// Dùng được cả ở trình duyệt lẫn máy chủ.

import { dateIn } from "./tz.ts";
import { isLate, memberName, type GroupTask, type Member } from "./groups.ts";

// ---------------- Thư mục và loại tài liệu ----------------
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const FOLDER_MIME = "application/vnd.google-apps.folder";

export type FolderKey = "tham_khao" | "nhap" | "nop" | "bien_ban";
export const SUBFOLDERS: { key: FolderKey; name: string }[] = [
  { key: "tham_khao", name: "Tài liệu tham khảo" },
  { key: "nhap", name: "Bản nháp" },
  { key: "nop", name: "Bản nộp" },
  { key: "bien_ban", name: "Biên bản họp" },
];
export const folderName = (k: string) => SUBFOLDERS.find((f) => f.key === k)?.name ?? "";

export type DocKind = "doc" | "sheet" | "slide";
export const DOC_KINDS: Record<DocKind, { mime: string; label: string; icon: string }> = {
  doc: { mime: "application/vnd.google-apps.document", label: "Google Docs (văn bản)", icon: "📄" },
  sheet: { mime: "application/vnd.google-apps.spreadsheet", label: "Google Sheets (bảng tính)", icon: "📊" },
  slide: { mime: "application/vnd.google-apps.presentation", label: "Google Slides (trình chiếu)", icon: "📽" },
};

/** Biểu tượng theo loại file. */
export function fileIcon(mime: string): string {
  for (const k of Object.values(DOC_KINDS)) if (k.mime === mime) return k.icon;
  if (mime === FOLDER_MIME) return "📁";
  if (mime === "application/pdf") return "📕";
  if (mime.startsWith("image/")) return "🖼";
  return "📎";
}

/** Mã file/thư mục Google Drive hợp lệ (chỉ chữ, số, gạch dưới, gạch ngang). */
export const isDriveId = (s: unknown): s is string => typeof s === "string" && /^[\w-]{10,200}$/.test(s);

// ---------------- Kiểu dữ liệu ----------------
export interface GroupFile {
  id: string;
  group_id: string;
  file_id: string;
  name: string;
  mime_type: string;
  web_view_link: string;
  folder_key: string;
  created_by_web: boolean;
  access_user_id: string | null;
  added_by: string | null;
  added_at: string;
  modified_time: string | null;
  last_editor: string;
}

export interface GroupDrive {
  group_id: string;
  owner_id: string;
  folder_id: string;
  folder_name: string;
  subfolders: Partial<Record<FolderKey, string>>;
}

/** Một phiên bản (revision) như Google Drive trả về. */
export interface Revision {
  id?: string;
  modifiedTime: string;
  lastModifyingUser?: { emailAddress?: string; displayName?: string };
}

/** Số lần sửa của một người trên một file. */
export interface RevAgg {
  email: string; // chữ thường, có thể rỗng nếu Google không cho biết
  name: string;
  count: number;
  last: string; // ISO lần sửa gần nhất
}

/** Số liệu lấy từ Google, lưu trong bảng group_contrib_cache. */
export interface ContribData {
  files: Record<string, RevAgg[]>; // file_id -> người sửa
  aliases?: Record<string, string>; // email Google (chữ thường) -> user_id, khi email Google khác email AllStack
  failed?: string[]; // file_id không đọc được lịch sử sửa
}

// ---------------- Đếm số lần sửa ----------------
/**
 * Gộp danh sách phiên bản của MỘT file thành số lần sửa theo từng người.
 * skipFirst: file do web tạo thì phiên bản đầu tiên là lúc tạo file trống (bằng Drive của trưởng nhóm), không tính là sửa.
 */
export function aggregateRevisions(revs: Revision[], skipFirst = false): RevAgg[] {
  const sorted = [...revs].filter((r) => r.modifiedTime).sort((a, b) => a.modifiedTime.localeCompare(b.modifiedTime));
  const list = skipFirst ? sorted.slice(1) : sorted;
  const by = new Map<string, RevAgg>();
  for (const r of list) {
    const email = (r.lastModifyingUser?.emailAddress ?? "").trim().toLowerCase();
    const name = (r.lastModifyingUser?.displayName ?? "").trim();
    const key = email || "name:" + name.toLowerCase();
    const cur = by.get(key);
    if (cur) {
      cur.count++;
      if (r.modifiedTime > cur.last) cur.last = r.modifiedTime;
    } else {
      by.set(key, { email, name, count: 1, last: r.modifiedTime });
    }
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

// ---------------- Quyền trên thư mục nhóm ----------------
export interface PermRow { user_id: string; email: string; permission_id: string }

/**
 * So thành viên hiện tại với quyền đã cấp: ai cần cấp thêm, quyền nào cần thu hồi.
 * Bỏ qua chủ thư mục (đã là chủ) và thành viên chưa có email. Đổi email thì thu hồi email cũ, cấp email mới.
 */
export function permDiff(
  members: Pick<Member, "user_id" | "email">[],
  perms: PermRow[],
  ownerId: string,
  ownerEmails: string[] = [],
): { grant: { user_id: string; email: string }[]; revoke: PermRow[] } {
  const skip = new Set(ownerEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  const want = new Map<string, string>();
  for (const m of members) {
    const email = (m.email ?? "").trim().toLowerCase();
    if (m.user_id === ownerId || !email || skip.has(email)) continue;
    want.set(m.user_id, email);
  }
  const have = new Map(perms.map((p) => [p.user_id, p]));
  const grant: { user_id: string; email: string }[] = [];
  const revoke: PermRow[] = [];
  for (const [user_id, email] of want) {
    const p = have.get(user_id);
    if (!p) grant.push({ user_id, email });
    else if (p.email.toLowerCase() !== email) {
      revoke.push(p);
      grant.push({ user_id, email });
    }
  }
  for (const p of perms) if (!want.has(p.user_id)) revoke.push(p);
  return { grant, revoke };
}

// ---------------- Bảng đóng góp ----------------
export interface ContribRow {
  user_id: string;
  name: string;
  filesAdded: number;
  edits: number;
  onTime: number; // việc xong đúng hạn (hoặc không có hạn)
  lateDone: number; // việc xong sau hạn
  overdue: number; // việc quá hạn mà chưa xong
  lastActive: string | null; // ISO
}

type TaskLike = Pick<GroupTask, "assignee_id" | "status" | "due_date"> & { done_at?: string | null };
type FileLike = Pick<GroupFile, "file_id" | "added_by" | "added_at">;

const later = (a: string | null, b: string | null | undefined) => (!b ? a : !a || b > a ? b : a);

/**
 * Bảng theo từng thành viên: số file đã thêm, số lần sửa (chỉ file trong danh sách nhóm), việc xong đúng hạn / trễ,
 * lần hoạt động gần nhất. Người sửa được nhận ra theo email (cả email Google khác email AllStack qua aliases), rồi theo tên.
 * Trả thêm "others": số lần sửa của người ngoài nhóm hoặc không nhận ra.
 */
export function contributionRows(
  members: Pick<Member, "user_id" | "display_name" | "email">[],
  files: FileLike[],
  data: ContribData | null,
  tasks: TaskLike[],
  tz: string,
  today: string,
): { rows: ContribRow[]; others: number } {
  const rows = new Map<string, ContribRow>();
  for (const m of members) {
    rows.set(m.user_id, { user_id: m.user_id, name: memberName(m), filesAdded: 0, edits: 0, onTime: 0, lateDone: 0, overdue: 0, lastActive: null });
  }
  const byEmail = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const m of members) {
    if (m.email) byEmail.set(m.email.trim().toLowerCase(), m.user_id);
    if (m.display_name) byName.set(m.display_name.trim().toLowerCase(), m.user_id);
  }
  for (const [email, uid] of Object.entries(data?.aliases ?? {})) if (rows.has(uid) && !byEmail.has(email)) byEmail.set(email.toLowerCase(), uid);

  for (const f of files) {
    const r = f.added_by ? rows.get(f.added_by) : undefined;
    if (r) {
      r.filesAdded++;
      r.lastActive = later(r.lastActive, f.added_at);
    }
  }

  let others = 0;
  const listed = new Set(files.map((f) => f.file_id));
  for (const [fileId, aggs] of Object.entries(data?.files ?? {})) {
    if (!listed.has(fileId)) continue; // file đã bị bỏ khỏi danh sách nhóm
    for (const a of aggs) {
      const uid = (a.email && byEmail.get(a.email)) || (a.name && byName.get(a.name.toLowerCase())) || "";
      const r = uid ? rows.get(uid) : undefined;
      if (!r) {
        others += a.count;
        continue;
      }
      r.edits += a.count;
      r.lastActive = later(r.lastActive, a.last);
    }
  }

  for (const t of tasks) {
    const r = t.assignee_id ? rows.get(t.assignee_id) : undefined;
    if (!r) continue;
    if (t.status === "done") {
      const doneDay = t.done_at ? dateIn(Date.parse(t.done_at), tz) : null;
      if (t.due_date && doneDay && doneDay > t.due_date) r.lateDone++;
      else r.onTime++; // không có hạn, hoặc xong trước khi web ghi lại ngày xong: tính đúng hạn
      r.lastActive = later(r.lastActive, t.done_at ?? null);
    } else if (isLate(t, today)) {
      r.overdue++;
    }
  }

  const list = [...rows.values()].sort((a, b) => b.edits + b.filesAdded - (a.edits + a.filesAdded) || a.name.localeCompare(b.name, "vi"));
  return { rows: list, others };
}

// ---------------- Khi nào lấy lại số liệu từ Google ----------------
export const AUTO_REFRESH_MS = 24 * 3600_000; // tự lấy lại mỗi ngày một lần
export const MIN_REFRESH_MS = 5 * 60_000; // bấm Làm mới: tối đa 5 phút một lần

/** Có nên gọi Google lấy số liệu mới không. */
export function shouldRefresh(refreshedAt: string | null | undefined, nowMs: number, force: boolean): boolean {
  if (!refreshedAt) return true;
  const age = nowMs - Date.parse(refreshedAt);
  if (!Number.isFinite(age)) return true;
  return force ? age >= MIN_REFRESH_MS : age >= AUTO_REFRESH_MS;
}

/** "5 phút trước", "3 giờ trước", "2 ngày trước". */
export function ago(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return "chưa có";
  const m = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 60_000));
  if (m < 1) return "vừa xong";
  if (m < 60) return `${m} phút trước`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} giờ trước`;
  return `${Math.round(h / 24)} ngày trước`;
}

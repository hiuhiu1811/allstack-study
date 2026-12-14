// Lớp lưu dữ liệu của phần Nhóm (chạy ở trình duyệt). Giống lib/store.ts, có 2 cách lưu:
// - Supabase: dữ liệu chung của cả nhóm, bảo mật bằng RLS (xem supabase/06-nhom.sql).
// - Chế độ thử: chỉ có một mình bạn, dữ liệu nằm trong trình duyệt (không mời được người khác).

import { addDays, toIso, ymd } from "./dates.ts";
import {
  DEFAULT_REMIND, slotStartIso, type BusyRange, type Group, type GroupTask, type GroupWithRole, type Invite,
  type Member, type Poll, type Role, type Vote, type VoteLevel,
} from "./groups.ts";
import { callApi } from "./profile.ts";
import { store } from "./store.ts";
import { supabase } from "./supabase.ts";

export interface Me { id: string; name: string; email: string }
export type MyTask = GroupTask & { group_name: string };
export type NewPoll = Pick<Poll, "group_id" | "title" | "week_start" | "day_start" | "day_end" | "duration_minutes" | "location">;
export interface VoteChange { slot: number; level: VoteLevel | null } // null = tẩy

export interface GroupStore {
  me(): Promise<Me>;
  listGroups(): Promise<GroupWithRole[]>;
  createGroup(name: string, description?: string): Promise<Group>;
  getGroup(id: string): Promise<Group | null>;
  updateGroup(id: string, patch: Partial<Pick<Group, "name" | "description">>): Promise<void>;
  deleteGroup(id: string): Promise<void>;
  members(groupId: string): Promise<Member[]>;
  removeMember(groupId: string, userId: string): Promise<void>;
  setRole(groupId: string, userId: string, role: Role): Promise<void>;
  listInvites(groupId: string): Promise<Invite[]>;
  createInvite(groupId: string, email: string | null): Promise<Invite>;
  deleteInvite(id: string): Promise<void>;
  inviteInfo(code: string): Promise<{ group_id: string; group_name: string; email: string | null; expired: boolean; already: boolean } | null>;
  join(code: string): Promise<string>;
  myInvites(): Promise<{ code: string; group_id: string; group_name: string }[]>;
  listTasks(groupId: string): Promise<GroupTask[]>;
  /** Việc giao cho tôi (mọi nhóm), lọc theo hạn nếu có from/to. */
  myTasks(from?: string, to?: string): Promise<MyTask[]>;
  addTask(groupId: string, row: Partial<GroupTask>): Promise<GroupTask>;
  updateTask(id: string, patch: Partial<GroupTask>): Promise<void>;
  deleteTask(id: string): Promise<void>;
  restoreTask(t: GroupTask): Promise<void>;
  listPolls(groupId: string): Promise<Poll[]>;
  getPoll(id: string): Promise<Poll | null>;
  createPoll(p: NewPoll): Promise<Poll>;
  deletePoll(id: string): Promise<void>;
  reopenPoll(id: string): Promise<void>;
  votes(pollId: string): Promise<Vote[]>;
  saveVotes(pollId: string, changes: VoteChange[]): Promise<void>;
  busy(groupId: string, fromIso: string, toIso: string): Promise<BusyRange[]>;
  /** Trưởng nhóm chốt: buổi họp vào lịch mọi thành viên. Trả về số người đã ghi lịch. */
  finalize(poll: Poll, slot: number): Promise<number>;
  /** Nghe thay đổi phiếu vote của người khác (Realtime). Trả về hàm hủy nghe. */
  subscribeVotes(pollId: string, onChange: () => void): () => void;
  /** Gửi thông báo qua email/Telegram (lời mời theo email, lịch họp đã chốt). Không bắt buộc thành công. */
  notify(type: "invite" | "chot", id: string): Promise<string>;
}

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

// ---------------- Supabase ----------------
let meCache: Me | null = null;
async function myId(): Promise<string> {
  return (await supaGroups.me()).id;
}

const supaGroups: GroupStore = {
  async me() {
    if (meCache) return meCache;
    const { data } = await supabase!.auth.getUser();
    const u = data.user;
    if (!u) throw new Error("Bạn cần đăng nhập.");
    meCache = { id: u.id, email: u.email ?? "", name: u.user_metadata?.full_name || u.email || "" };
    return meCache;
  },
  async listGroups() {
    const { data, error } = await supabase!.from("group_members").select("role, groups(*)").eq("user_id", await myId());
    fail(error);
    const rows = (data ?? []) as unknown as { role: Role; groups: Group | null }[];
    return rows.filter((r) => r.groups).map((r) => ({ ...r.groups!, role: r.role }))
      .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  },
  async createGroup(name, description = "") {
    const { data, error } = await supabase!.from("groups").insert({ name, description }).select().single();
    fail(error);
    return data as Group;
  },
  async getGroup(id) {
    const { data, error } = await supabase!.from("groups").select("*").eq("id", id).maybeSingle();
    fail(error);
    return (data as Group | null) ?? null;
  },
  async updateGroup(id, patch) {
    const { error } = await supabase!.from("groups").update(patch).eq("id", id);
    fail(error);
  },
  async deleteGroup(id) {
    const { error } = await supabase!.from("groups").delete().eq("id", id);
    fail(error);
  },
  async members(groupId) {
    const { data, error } = await supabase!.from("group_members").select("*").eq("group_id", groupId).order("joined_at");
    fail(error);
    return (data ?? []) as Member[];
  },
  async removeMember(groupId, userId) {
    const { error } = await supabase!.from("group_members").delete().eq("group_id", groupId).eq("user_id", userId);
    fail(error);
    await syncDrive(groupId); // thu hồi quyền Drive nhóm của người vừa rời
  },
  async setRole(groupId, userId, role) {
    const { error } = await supabase!.from("group_members").update({ role }).eq("group_id", groupId).eq("user_id", userId);
    fail(error);
  },
  async listInvites(groupId) {
    const { data, error } = await supabase!.from("group_invites").select("*").eq("group_id", groupId)
      .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false });
    fail(error);
    return (data ?? []) as Invite[];
  },
  async createInvite(groupId, email) {
    const { data, error } = await supabase!.from("group_invites").insert({ group_id: groupId, email }).select().single();
    fail(error);
    return data as Invite;
  },
  async deleteInvite(id) {
    const { error } = await supabase!.from("group_invites").delete().eq("id", id);
    fail(error);
  },
  async inviteInfo(code) {
    const { data, error } = await supabase!.rpc("invite_info", { p_code: code });
    fail(error);
    return ((data ?? []) as { group_id: string; group_name: string; email: string | null; expired: boolean; already: boolean }[])[0] ?? null;
  },
  async join(code) {
    const { data, error } = await supabase!.rpc("join_group", { p_code: code });
    fail(error);
    await syncDrive(data as string); // cấp quyền sửa thư mục Drive nhóm cho người mới vào
    return data as string;
  },
  async myInvites() {
    const { data, error } = await supabase!.rpc("my_invites");
    fail(error);
    return (data ?? []) as { code: string; group_id: string; group_name: string }[];
  },
  async listTasks(groupId) {
    const { data, error } = await supabase!.from("group_tasks").select("*").eq("group_id", groupId).order("created_at", { ascending: false });
    fail(error);
    return (data ?? []) as GroupTask[];
  },
  async myTasks(from, to) {
    let q = supabase!.from("group_tasks").select("*, groups(name)").eq("assignee_id", await myId());
    if (from) q = q.gte("due_date", from);
    if (to) q = q.lte("due_date", to);
    const { data, error } = await q.order("due_date");
    fail(error);
    return ((data ?? []) as (GroupTask & { groups: { name: string } | null })[]).map(({ groups, ...t }) => ({ ...t, group_name: groups?.name ?? "" }));
  },
  async addTask(groupId, row) {
    const { data, error } = await supabase!.from("group_tasks").insert({ ...row, group_id: groupId }).select().single();
    fail(error);
    return data as GroupTask;
  },
  async updateTask(id, patch) {
    const { error } = await supabase!.from("group_tasks").update(patch).eq("id", id);
    fail(error);
  },
  async deleteTask(id) {
    const { error } = await supabase!.from("group_tasks").delete().eq("id", id);
    fail(error);
  },
  async restoreTask(t) {
    const { error } = await supabase!.from("group_tasks").insert({ ...t, created_by: await myId() });
    fail(error);
  },
  async listPolls(groupId) {
    const { data, error } = await supabase!.from("meeting_polls").select("*").eq("group_id", groupId).order("created_at", { ascending: false });
    fail(error);
    return (data ?? []) as Poll[];
  },
  async getPoll(id) {
    const { data, error } = await supabase!.from("meeting_polls").select("*").eq("id", id).maybeSingle();
    fail(error);
    return (data as Poll | null) ?? null;
  },
  async createPoll(p) {
    const { data, error } = await supabase!.from("meeting_polls").insert(p).select().single();
    fail(error);
    return data as Poll;
  },
  async deletePoll(id) {
    const { error } = await supabase!.from("meeting_polls").delete().eq("id", id);
    fail(error);
  },
  async reopenPoll(id) {
    const { error } = await supabase!.from("meeting_polls").update({ status: "open" }).eq("id", id);
    fail(error);
  },
  async votes(pollId) {
    const { data, error } = await supabase!.from("poll_votes").select("*").eq("poll_id", pollId);
    fail(error);
    return (data ?? []) as Vote[];
  },
  async saveVotes(pollId, changes) {
    const me = await myId();
    const up = changes.filter((c) => c.level).map((c) => ({ poll_id: pollId, user_id: me, slot: c.slot, level: c.level }));
    const del = changes.filter((c) => !c.level).map((c) => c.slot);
    if (up.length) fail((await supabase!.from("poll_votes").upsert(up)).error);
    if (del.length) fail((await supabase!.from("poll_votes").delete().eq("poll_id", pollId).eq("user_id", me).in("slot", del)).error);
  },
  async busy(groupId, fromIso, toIso) {
    const { data, error } = await supabase!.rpc("group_busy", { gid: groupId, from_at: fromIso, to_at: toIso });
    fail(error);
    return (data ?? []) as BusyRange[];
  },
  async finalize(poll, slot) {
    const { data, error } = await supabase!.rpc("finalize_poll", { pid: poll.id, p_slot: slot });
    fail(error);
    return data as number;
  },
  subscribeVotes(pollId, onChange) {
    const ch = supabase!
      .channel("phieu-" + pollId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "poll_votes", filter: `poll_id=eq.${pollId}` }, onChange)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "poll_votes", filter: `poll_id=eq.${pollId}` }, onChange)
      // Sự kiện xóa không lọc được theo cột nên nghe tất cả rồi tự lọc
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "poll_votes" }, (p) => {
        const old = p.old as { poll_id?: string };
        if (!old?.poll_id || old.poll_id === pollId) onChange();
      })
      .subscribe();
    return () => { supabase!.removeChannel(ch); };
  },
  async notify(type, id) {
    try {
      const r = await callApi<{ sent?: number; message?: string }>("/api/nhom/thong-bao", "POST", { type, id });
      return r.message ?? "";
    } catch (e) {
      return "Chưa gửi được thông báo: " + (e as Error).message;
    }
  },
};

/** Nhờ máy chủ đồng bộ quyền Drive nhóm theo danh sách thành viên. Lỗi thì bỏ qua (lượt quét hằng ngày sẽ làm lại). */
async function syncDrive(groupId: string): Promise<void> {
  await callApi("/api/drive", "POST", { action: "sync", groupId }).catch(() => {});
}

// ---------------- Chế độ thử (trình duyệt) ----------------
const DEMO_ME: Me = { id: "demo", name: "Bạn (chế độ thử)", email: "" };
const K = { groups: "allstack_demo_groups", tasks: "allstack_demo_group_tasks", polls: "allstack_demo_polls", votes: "allstack_demo_poll_votes" };

function load<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(key) || "[]") as T[];
  } catch {
    return [];
  }
}
function save<T>(key: string, rows: T[]) {
  localStorage.setItem(key, JSON.stringify(rows));
}
const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const demoMember = (group_id: string): Member => ({ group_id, user_id: DEMO_ME.id, role: "leader", display_name: DEMO_ME.name, email: "" });
const noInvite = () => { throw new Error("Chế độ thử chưa nối Supabase nên chưa mời được người khác."); };

const localGroups: GroupStore = {
  async me() { return DEMO_ME; },
  async listGroups() {
    return load<Group>(K.groups).map((g) => ({ ...g, role: "leader" as Role, member_count: 1 })).sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  },
  async createGroup(name, description = "") {
    const g: Group = { id: uuid(), name, description, owner_id: DEMO_ME.id, created_at: now() };
    save(K.groups, [...load<Group>(K.groups), g]);
    return g;
  },
  async getGroup(id) { return load<Group>(K.groups).find((g) => g.id === id) ?? null; },
  async updateGroup(id, patch) { save(K.groups, load<Group>(K.groups).map((g) => (g.id === id ? { ...g, ...patch } : g))); },
  async deleteGroup(id) {
    save(K.groups, load<Group>(K.groups).filter((g) => g.id !== id));
    save(K.tasks, load<GroupTask>(K.tasks).filter((t) => t.group_id !== id));
    save(K.polls, load<Poll>(K.polls).filter((p) => p.group_id !== id));
  },
  async members(groupId) { return [demoMember(groupId)]; },
  async removeMember() { throw new Error("Chế độ thử chỉ có một mình bạn trong nhóm."); },
  async setRole() {},
  async listInvites() { return []; },
  createInvite: async () => noInvite(),
  async deleteInvite() {},
  async inviteInfo() { return null; },
  join: async () => noInvite(),
  async myInvites() { return []; },
  async listTasks(groupId) {
    return load<GroupTask>(K.tasks).filter((t) => t.group_id === groupId).sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  },
  async myTasks(from, to) {
    const names = new Map(load<Group>(K.groups).map((g) => [g.id, g.name]));
    return load<GroupTask>(K.tasks)
      .filter((t) => t.assignee_id === DEMO_ME.id && names.has(t.group_id))
      .filter((t) => (!from || (t.due_date && t.due_date >= from)) && (!to || (t.due_date && t.due_date <= to)))
      .map((t) => ({ ...t, group_name: names.get(t.group_id) ?? "" }))
      .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  },
  async addTask(groupId, row) {
    const t: GroupTask = {
      id: uuid(), group_id: groupId, title: "", assignee_id: null, assigned_on: ymd(new Date()), due_date: null,
      status: "todo", remind: DEFAULT_REMIND, created_by: DEMO_ME.id, created_at: now(), ...row,
    };
    save(K.tasks, [...load<GroupTask>(K.tasks), t]);
    return t;
  },
  async updateTask(id, patch) {
    const doneAt = (t: GroupTask) => (!patch.status || patch.status === t.status ? t.done_at ?? null : patch.status === "done" ? now() : null);
    save(K.tasks, load<GroupTask>(K.tasks).map((t) => (t.id === id ? { ...t, ...patch, done_at: doneAt(t) } : t)));
  },
  async deleteTask(id) { save(K.tasks, load<GroupTask>(K.tasks).filter((t) => t.id !== id)); },
  async restoreTask(t) { save(K.tasks, [...load<GroupTask>(K.tasks), t]); },
  async listPolls(groupId) {
    return load<Poll>(K.polls).filter((p) => p.group_id === groupId).sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  },
  async getPoll(id) { return load<Poll>(K.polls).find((p) => p.id === id) ?? null; },
  async createPoll(p) {
    const poll: Poll = { ...p, id: uuid(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Ho_Chi_Minh", status: "open", final_slot: null, created_by: DEMO_ME.id, created_at: now() };
    save(K.polls, [...load<Poll>(K.polls), poll]);
    return poll;
  },
  async deletePoll(id) {
    save(K.polls, load<Poll>(K.polls).filter((p) => p.id !== id));
    save(K.votes, load<Vote>(K.votes).filter((v) => v.poll_id !== id));
  },
  async reopenPoll(id) { save(K.polls, load<Poll>(K.polls).map((p) => (p.id === id ? { ...p, status: "open" as const } : p))); },
  async votes(pollId) { return load<Vote>(K.votes).filter((v) => v.poll_id === pollId); },
  async saveVotes(pollId, changes) {
    const map = new Map(load<Vote>(K.votes).map((v) => [`${v.poll_id}|${v.user_id}|${v.slot}`, v]));
    for (const c of changes) {
      const key = `${pollId}|${DEMO_ME.id}|${c.slot}`;
      if (c.level) map.set(key, { poll_id: pollId, user_id: DEMO_ME.id, slot: c.slot, level: c.level });
      else map.delete(key);
    }
    save(K.votes, [...map.values()]);
  },
  async busy(_groupId, fromIso, toIso) {
    const evs = await store.listEvents(fromIso, toIso);
    return evs.filter((e) => !e.cancelled && !e.all_day)
      .map((e) => ({ user_id: DEMO_ME.id, start_at: e.start_at, end_at: e.end_at ?? new Date(new Date(e.start_at).getTime() + 3600_000).toISOString() }));
  },
  async finalize(poll, slot) {
    const group = await this.getGroup(poll.group_id);
    const start = slotStartIso(poll.week_start, slot, poll.tz);
    const old = (await store.listEvents(toIso(addDays(poll.week_start, -1), null), toIso(addDays(poll.week_start, 8), null))).filter((e) => e.poll_id === poll.id);
    if (old.length) await store.deleteEvents(old.map((e) => e.id));
    await store.insertEvents([{
      title: `${poll.title} (${group?.name ?? "Nhóm"})`, start_at: start,
      end_at: new Date(new Date(start).getTime() + poll.duration_minutes * 60_000).toISOString(), all_day: false,
      location: poll.location, note: "Lịch họp nhóm đã chốt trên AllStack.", kind: "hop", remind_minutes: 60,
      cancelled: false, done: false, series_id: null, poll_id: poll.id,
    }]);
    save(K.polls, load<Poll>(K.polls).map((p) => (p.id === poll.id ? { ...p, status: "closed" as const, final_slot: slot } : p)));
    return 1;
  },
  subscribeVotes() { return () => {}; },
  async notify() { return ""; },
};

export const groups: GroupStore = supabase ? supaGroups : localGroups;

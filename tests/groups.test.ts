// Thử phần Nhóm: trễ hạn, lịch nhắc hạn việc, xếp hạng khung giờ họp. Chạy: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  busySlots, dueTaskReminders, heat, isLate, lateNoticeDue, mondayOf, rankWindows, remindOffsets,
  slotLabel, slotOf, slotStartIso, tasksText, taskReminderText,
} from "../lib/groups.ts";

const VN = "Asia/Ho_Chi_Minh";
const at = (iso: string) => Date.parse(iso);

const task = (over: object = {}) => ({
  id: "t1", title: "Làm slide", due_date: "2026-12-11" as string | null, status: "todo" as const,
  remind: "1d_morning" as const, assignee_id: "u1" as string | null, ...over,
});

test("trễ hạn: quá hạn mà chưa Xong", () => {
  assert.equal(isLate(task(), "2026-12-11"), false); // đúng ngày hạn: chưa trễ
  assert.equal(isLate(task(), "2026-12-12"), true);
  assert.equal(isLate(task({ status: "done" }), "2026-12-12"), false);
  assert.equal(isLate(task({ due_date: null }), "2026-12-12"), false);
});

test("nhắc hạn: các kiểu nhắc", () => {
  assert.deepEqual(remindOffsets("1d_morning"), [1, 0]);
  assert.deepEqual(remindOffsets("3d"), [3]);
  assert.deepEqual(remindOffsets("none"), []);
});

test("nhắc hạn: giao việc hạn mai thì hôm nay nhận nhắc '1 ngày trước' (từ 7h sáng, giờ VN)", () => {
  const t = task(); // hạn 11/12
  // 6:55 sáng 10/12 giờ VN = 23:55 UTC 9/12: chưa tới giờ nhắc
  assert.equal(dueTaskReminders(t, VN, at("2026-12-09T23:55:00Z")).length, 0);
  // 7:05 sáng 10/12
  const r = dueTaskReminders(t, VN, at("2026-12-10T00:05:00Z"));
  assert.deepEqual(r, [{ ref: "t1|1|2026-12-11", daysBefore: 1 }]);
  // Giao lúc 21h tối 10/12 vẫn nhắc bù trong ngày
  assert.equal(dueTaskReminders(t, VN, at("2026-12-10T14:00:00Z")).length, 1);
  // Sáng ngày hạn 11/12, 7h30
  assert.deepEqual(dueTaskReminders(t, VN, at("2026-12-11T00:30:00Z")).map((x) => x.daysBefore), [0]);
  // Không nhắc khi đã xong, không có người làm, hoặc chọn Không nhắc
  assert.equal(dueTaskReminders(task({ status: "done" }), VN, at("2026-12-10T00:05:00Z")).length, 0);
  assert.equal(dueTaskReminders(task({ assignee_id: null }), VN, at("2026-12-10T00:05:00Z")).length, 0);
  assert.equal(dueTaskReminders(task({ remind: "none" }), VN, at("2026-12-10T00:05:00Z")).length, 0);
});

test("nhắc hạn: đổi hạn thì khóa chống trùng đổi theo (được nhắc lại)", () => {
  const a = dueTaskReminders(task({ remind: "3d", due_date: "2026-12-13" }), VN, at("2026-12-10T01:00:00Z"));
  assert.equal(a[0].ref, "t1|3|2026-12-13");
});

test("báo trễ hạn: từ 7h sáng ngày sau hạn", () => {
  assert.equal(lateNoticeDue(task(), VN, at("2026-12-11T20:00:00Z")), false); // 3h sáng 12/12
  assert.equal(lateNoticeDue(task(), VN, at("2026-12-12T00:01:00Z")), true); // 7h01 12/12
  assert.equal(lateNoticeDue(task({ status: "done" }), VN, at("2026-12-13T00:00:00Z")), false);
});

test("tin nhắc và lệnh /viec", () => {
  assert.match(taskReminderText(task(), "Nhóm Toán", "2026-12-10"), /Làm slide.*Nhóm Toán[\s\S]*ngày mai/);
  const txt = tasksText([
    { ...task({ title: "B", due_date: "2026-12-20" }), group_name: "G" },
    { ...task({ title: "A", due_date: "2026-12-08" }), group_name: "G" },
    { ...task({ title: "C", status: "done" }), group_name: "G" },
  ], "2026-12-10");
  assert.ok(txt.indexOf("A") < txt.indexOf("B"));
  assert.match(txt, /TRỄ HẠN/);
  assert.doesNotMatch(txt, /· C ·/);
  assert.match(tasksText([], "2026-12-10"), /không có việc/);
});

test("ô giờ: đổi sang thời điểm theo giờ VN", () => {
  assert.equal(slotOf(1, 14), 38);
  assert.equal(slotStartIso("2026-12-14", 38, VN), "2026-12-15T07:00:00.000Z"); // Thứ 3 14h VN
  assert.equal(slotLabel("2026-12-14", 38, 90), "T3 15/12 14:00–15:30");
  assert.equal(mondayOf("2026-12-10"), "2026-12-07");
  assert.equal(mondayOf("2026-12-13"), "2026-12-07"); // Chủ nhật
  assert.equal(mondayOf("2026-12-14"), "2026-12-14");
});

test("lịch bận đổi thành ô giờ (không cần tiêu đề)", () => {
  // Thứ 2 14/12, 9h–10h30 giờ VN
  const m = busySlots([{ user_id: "u1", start_at: "2026-12-14T02:00:00Z", end_at: "2026-12-14T03:30:00Z" }], "2026-12-14", VN);
  assert.deepEqual([...m.get("u1")!].sort((a, b) => a - b), [9, 10]);
});

test("xếp hạng khung giờ: nhiều người Rảnh lên đầu, rồi Có thể", () => {
  const poll = { day_start: 8, day_end: 12, duration_minutes: 60 };
  const v = (user_id: string, slot: number, level: "free" | "maybe") => ({ user_id, slot, level });
  const votes = [
    v("a", 9, "free"), v("b", 9, "free"), v("c", 9, "maybe"),
    v("a", 10, "free"), v("b", 10, "free"), v("c", 10, "free"),
    v("a", 8, "maybe"),
  ];
  const w = rankWindows(poll, votes, ["a", "b", "c", "d"]);
  assert.equal(w[0].start, 10);
  assert.deepEqual(w[0].free, ["a", "b", "c"]);
  assert.deepEqual(w[0].noVote, ["d"]);
  assert.equal(w[1].start, 9);
  assert.deepEqual(w[1].maybe, ["c"]);
  assert.equal(w[2].start, 8);
  assert.deepEqual(w[2].busy, ["b", "c"]);
});

test("xếp hạng khung giờ: họp 2 tiếng cần rảnh cả 2 ô, người chưa vote mà lịch bận thì tính là bận", () => {
  const poll = { day_start: 8, day_end: 12, duration_minutes: 120 };
  const votes = [
    { user_id: "a", slot: 8, level: "free" as const }, { user_id: "a", slot: 9, level: "free" as const },
    { user_id: "b", slot: 9, level: "free" as const }, { user_id: "b", slot: 10, level: "free" as const },
  ];
  const w = rankWindows(poll, votes, ["a", "b", "c"], new Map([["c", new Set([8])]]));
  const at8 = w.find((x) => x.start === 8)!;
  assert.deepEqual(at8.free, ["a"]);
  assert.deepEqual(at8.busy, ["b", "c"]);
  assert.ok(!w.some((x) => x.start === 11)); // 11h + 2 tiếng vượt 12h
  const h = heat(votes);
  assert.deepEqual(h.get(9), { free: 2, maybe: 0 });
});

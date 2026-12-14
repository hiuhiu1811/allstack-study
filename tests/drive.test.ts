// Thử phần Drive nhóm và Đóng góp: đếm số lần sửa, so quyền thư mục, bảng đóng góp. Chạy: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateRevisions, ago, contributionRows, isDriveId, permDiff, shouldRefresh, type ContribData } from "../lib/drive.ts";

const VN = "Asia/Ho_Chi_Minh";
const rev = (t: string, email = "", name = "") => ({ modifiedTime: t, lastModifyingUser: { emailAddress: email, displayName: name } });

test("đếm sửa: gộp theo email, không phân biệt hoa thường, nhớ lần sửa cuối", () => {
  const a = aggregateRevisions([
    rev("2026-12-01T10:00:00Z", "An@gmail.com", "An"),
    rev("2026-12-03T10:00:00Z", "an@gmail.com", "An"),
    rev("2026-12-02T10:00:00Z", "binh@gmail.com", "Bình"),
  ]);
  assert.equal(a.length, 2);
  assert.deepEqual(a[0], { email: "an@gmail.com", name: "An", count: 2, last: "2026-12-03T10:00:00Z" });
  assert.equal(a[1].count, 1);
});

test("đếm sửa: file do web tạo thì bỏ phiên bản đầu (lúc tạo file trống)", () => {
  const revs = [rev("2026-12-02T10:00:00Z", "an@gmail.com"), rev("2026-12-01T09:00:00Z", "truong@gmail.com")];
  const a = aggregateRevisions(revs, true);
  assert.equal(a.length, 1);
  assert.equal(a[0].email, "an@gmail.com");
  assert.equal(aggregateRevisions([], true).length, 0);
});

test("đếm sửa: không có email thì gộp theo tên", () => {
  const a = aggregateRevisions([rev("2026-12-01T10:00:00Z", "", "Chi"), rev("2026-12-01T11:00:00Z", "", "chi")]);
  assert.equal(a.length, 1);
  assert.equal(a[0].count, 2);
});

test("quyền thư mục: cấp cho người mới, thu hồi người rời, bỏ qua chủ thư mục và người chưa có email", () => {
  const members = [
    { user_id: "owner", email: "truong@gmail.com" },
    { user_id: "a", email: "an@gmail.com" },
    { user_id: "c", email: "" },
    { user_id: "d", email: "Dung@Gmail.com" },
  ];
  const perms = [
    { user_id: "a", email: "an@gmail.com", permission_id: "p1" },
    { user_id: "b", email: "binh@gmail.com", permission_id: "p2" }, // đã rời nhóm
  ];
  const d = permDiff(members, perms, "owner");
  assert.deepEqual(d.grant, [{ user_id: "d", email: "dung@gmail.com" }]);
  assert.deepEqual(d.revoke.map((p) => p.permission_id), ["p2"]);
});

test("quyền thư mục: đổi email thì thu hồi email cũ, cấp email mới; email Google của chủ thư mục bỏ qua", () => {
  const d = permDiff(
    [{ user_id: "a", email: "an.moi@gmail.com" }, { user_id: "x", email: "chu@gmail.com" }],
    [{ user_id: "a", email: "an@gmail.com", permission_id: "p1" }],
    "owner",
    ["CHU@gmail.com"],
  );
  assert.deepEqual(d.grant, [{ user_id: "a", email: "an.moi@gmail.com" }]);
  assert.deepEqual(d.revoke.map((p) => p.permission_id), ["p1"]);
  assert.deepEqual(permDiff([], [], "owner"), { grant: [], revoke: [] });
});

test("bảng đóng góp: file đã thêm, số lần sửa, việc đúng hạn / trễ, hoạt động gần nhất", () => {
  const members = [
    { user_id: "u1", display_name: "An", email: "an@sv.edu.vn" },
    { user_id: "u2", display_name: "Bình", email: "binh@gmail.com" },
    { user_id: "u3", display_name: "Chi", email: "chi@gmail.com" },
  ];
  const files = [
    { file_id: "f1", added_by: "u1", added_at: "2026-12-01T01:00:00Z" },
    { file_id: "f2", added_by: "u2", added_at: "2026-12-02T01:00:00Z" },
  ];
  const data: ContribData = {
    files: {
      f1: [
        { email: "an.google@gmail.com", name: "An G", count: 4, last: "2026-12-05T03:00:00Z" }, // email Google khác email AllStack
        { email: "binh@gmail.com", name: "Bình", count: 2, last: "2026-12-03T03:00:00Z" },
        { email: "", name: "Chi", count: 1, last: "2026-12-04T03:00:00Z" }, // chỉ có tên
        { email: "la@gmail.com", name: "Người lạ", count: 3, last: "2026-12-04T03:00:00Z" },
      ],
      f9: [{ email: "binh@gmail.com", name: "Bình", count: 50, last: "2026-12-09T03:00:00Z" }], // đã bỏ khỏi nhóm: không tính
    },
    aliases: { "an.google@gmail.com": "u1" },
  };
  const tasks = [
    { assignee_id: "u1", status: "done" as const, due_date: "2026-12-05", done_at: "2026-12-05T16:30:00Z" }, // 23h30 ngày 5 giờ VN: đúng hạn
    { assignee_id: "u1", status: "done" as const, due_date: "2026-12-05", done_at: "2026-12-05T17:30:00Z" }, // 0h30 ngày 6 giờ VN: trễ
    { assignee_id: "u2", status: "done" as const, due_date: "2026-12-01", done_at: null }, // xong trước khi có cột done_at: tính đúng hạn
    { assignee_id: "u2", status: "todo" as const, due_date: "2026-12-10" }, // quá hạn chưa xong
    { assignee_id: "u3", status: "doing" as const, due_date: "2026-12-20" }, // chưa tới hạn
    { assignee_id: null, status: "done" as const, due_date: null },
  ];
  const { rows, others } = contributionRows(members, files, data, tasks, VN, "2026-12-12");
  const by = Object.fromEntries(rows.map((r) => [r.user_id, r]));
  assert.equal(by.u1.filesAdded, 1);
  assert.equal(by.u1.edits, 4);
  assert.equal(by.u1.onTime, 1);
  assert.equal(by.u1.lateDone, 1);
  assert.equal(by.u1.lastActive, "2026-12-05T17:30:00Z");
  assert.equal(by.u2.edits, 2);
  assert.equal(by.u2.onTime, 1);
  assert.equal(by.u2.overdue, 1);
  assert.equal(by.u2.lastActive, "2026-12-03T03:00:00Z");
  assert.equal(by.u3.edits, 1);
  assert.equal(by.u3.overdue, 0);
  assert.equal(others, 3);
  assert.equal(rows[0].user_id, "u1"); // xếp theo tổng file + lần sửa
});

test("bảng đóng góp: chưa có số liệu Drive vẫn ra bảng từ việc nhóm", () => {
  const { rows, others } = contributionRows([{ user_id: "u1", display_name: "", email: "an@gmail.com" }], [], null, [], VN, "2026-12-12");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "an"); // chưa có tên thì lấy phần trước @ của email
  assert.equal(rows[0].lastActive, null);
  assert.equal(others, 0);
});

test("lấy lại số liệu: tự động mỗi ngày, bấm Làm mới tối đa 5 phút một lần", () => {
  const now = Date.parse("2026-12-12T10:00:00Z");
  assert.equal(shouldRefresh(null, now, false), true);
  assert.equal(shouldRefresh("2026-12-12T08:00:00Z", now, false), false);
  assert.equal(shouldRefresh("2026-12-11T09:59:00Z", now, false), true);
  assert.equal(shouldRefresh("2026-12-12T09:58:00Z", now, true), false);
  assert.equal(shouldRefresh("2026-12-12T09:50:00Z", now, true), true);
});

test("tiện ích: mã Drive hợp lệ, thời gian tương đối", () => {
  assert.equal(isDriveId("1AbC_dEf-123456789"), true);
  assert.equal(isDriveId("../../x"), false);
  assert.equal(isDriveId(42), false);
  const now = Date.parse("2026-12-12T10:00:00Z");
  assert.equal(ago(null, now), "chưa có");
  assert.equal(ago("2026-12-12T09:30:00Z", now), "30 phút trước");
  assert.equal(ago("2026-12-12T07:00:00Z", now), "3 giờ trước");
  assert.equal(ago("2026-12-10T10:00:00Z", now), "2 ngày trước");
});

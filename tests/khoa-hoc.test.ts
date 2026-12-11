// Thử phần Khóa học: lọc, sắp xếp, chuẩn hóa link, kiểm tra bình luận, đọc og:title. Chạy: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EMPTY_FILTERS, filterCourses, fold, hasBannedWord, hasLink, platformFromUrl, reviewStatusFor, sortCourses, urlKey, validUrl,
  type Course,
} from "../lib/courses.ts";
import { SEED_COURSES } from "../lib/course-seed.ts";
import { isPrivateIp, parseMeta } from "../lib/link-preview.ts";

const mk = (p: Partial<Course>): Course => ({
  id: p.title ?? "x", title: "x", platform: "", url: "https://a.com", topic: "Lập trình", level: "Cơ bản",
  is_free: true, language: "vi", hours: null, description: "", syllabus: null, image_url: "", status: "approved",
  submitted_by: null, rating_avg: 0, rating_count: 0, created_at: "2026-01-01T00:00:00Z", ...p,
});

const LIST = [
  mk({ title: "Excel cơ bản", topic: "Excel/Office", hours: 8, rating_avg: 4.8, rating_count: 10, created_at: "2026-01-03T00:00:00Z" }),
  mk({ title: "Google Data Analytics", topic: "Dữ liệu", is_free: false, language: "en", hours: 180, rating_avg: 4.5, rating_count: 50 }),
  mk({ title: "SQL nâng cao", topic: "Dữ liệu", level: "Nâng cao", rating_avg: 4.8, rating_count: 3, created_at: "2026-01-05T00:00:00Z" }),
  mk({ title: "Tiếng Anh giao tiếp", topic: "Tiếng Anh", hours: 20, created_at: "2026-01-02T00:00:00Z" }),
];

test("lọc theo chủ đề, trình độ, chi phí, ngôn ngữ", () => {
  const t = (f: Partial<typeof EMPTY_FILTERS>) => filterCourses(LIST, { ...EMPTY_FILTERS, ...f }).map((c) => c.title);
  assert.equal(t({}).length, 4);
  assert.deepEqual(t({ topics: ["Dữ liệu"] }).sort(), ["Google Data Analytics", "SQL nâng cao"]);
  assert.deepEqual(t({ levels: ["Nâng cao"] }), ["SQL nâng cao"]);
  assert.deepEqual(t({ fee: "paid" }), ["Google Data Analytics"]);
  assert.equal(t({ fee: "free" }).length, 3);
  assert.deepEqual(t({ langs: ["en"] }), ["Google Data Analytics"]);
  assert.deepEqual(t({ topics: ["Dữ liệu"], fee: "free" }), ["SQL nâng cao"]);
});

test("tìm kiếm không cần gõ dấu", () => {
  assert.equal(fold("Tiếng Việt Đà Nẵng"), "tieng viet da nang");
  const t = (q: string) => filterCourses(LIST, { ...EMPTY_FILTERS, q }).map((c) => c.title);
  assert.deepEqual(t("tieng anh"), ["Tiếng Anh giao tiếp"]);
  assert.deepEqual(t("SQL nang"), ["SQL nâng cao"]);
  assert.deepEqual(t("khong co"), []);
});

test("sắp xếp theo điểm, mới nhất, thời lượng (khóa không có thời lượng ở cuối)", () => {
  assert.deepEqual(sortCourses(LIST, "rating").map((c) => c.title), ["Excel cơ bản", "SQL nâng cao", "Google Data Analytics", "Tiếng Anh giao tiếp"]);
  assert.equal(sortCourses(LIST, "newest")[0].title, "SQL nâng cao");
  assert.deepEqual(sortCourses(LIST, "hours_asc").map((c) => c.hours), [8, 20, 180, null]);
  assert.deepEqual(sortCourses(LIST, "hours_desc").map((c) => c.hours), [180, 20, 8, null]);
});

test("chuẩn hóa link để phát hiện trùng", () => {
  assert.equal(urlKey(" https://www.Coursera.org/learn/abc/ "), "coursera.org/learn/abc");
  assert.equal(urlKey("http://coursera.org/learn/abc#gioi-thieu"), "coursera.org/learn/abc");
  assert.notEqual(urlKey("https://youtube.com/watch?v=1"), urlKey("https://youtube.com/watch?v=2"));
  assert.ok(validUrl("https://py4e.com"));
  assert.ok(!validUrl("py4e.com"));
  assert.ok(!validUrl("javascript:alert(1)"));
  assert.ok(!validUrl("http://localhost"));
});

test("bình luận có từ cấm hoặc link thì chờ duyệt", () => {
  const banned = ["đm", "vcl", "fuck"];
  assert.equal(reviewStatusFor("Khóa rất hay, dễ hiểu", banned), "visible");
  assert.equal(reviewStatusFor("Khóa dở ĐM!", banned), "pending");
  assert.equal(reviewStatusFor("hay vcl.", banned), "pending");
  assert.equal(reviewStatusFor("xem thêm ở abc.com nhé", banned), "pending");
  assert.equal(reviewStatusFor("link https://x.y", banned), "pending");
  assert.equal(reviewStatusFor("", banned), "visible");
  // Khớp nguyên từ: "fuckup" chứa "fuck" nhưng không phải nguyên từ; "đmx" cũng vậy
  assert.ok(!hasBannedWord("fuckup đmx", banned));
  assert.ok(hasBannedWord("Fuck, cái này", banned));
  assert.ok(!hasLink("Học 3.5 giờ, rất ok"));
  assert.ok(hasLink("vào www.abc nhé"));
});

test("đoán nền tảng từ link", () => {
  assert.equal(platformFromUrl("https://www.youtube.com/watch?v=1"), "YouTube");
  assert.equal(platformFromUrl("https://youtu.be/abc"), "YouTube");
  assert.equal(platformFromUrl("https://www.coursera.org/learn/x"), "Coursera");
  assert.equal(platformFromUrl("https://sqlbolt.com/"), "Sqlbolt");
  assert.equal(platformFromUrl("không phải link"), "");
});

test("đọc og:title, og:image từ HTML", () => {
  const html = `<html><head><title>Tên dự phòng</title>
    <meta property="og:title" content="Learning How to Learn &amp; More">
    <meta content="/img/a.png" property="og:image" />
    <meta name="description" content='Mô tả "hay"'>
    <meta property="og:site_name" content="Coursera"></head></html>`;
  const m = parseMeta(html, "https://www.coursera.org/learn/x");
  assert.equal(m.title, "Learning How to Learn & More");
  assert.equal(m.image, "https://www.coursera.org/img/a.png");
  assert.equal(m.description, 'Mô tả "hay"');
  assert.equal(m.siteName, "Coursera");
  const m2 = parseMeta("<title>\n  Chỉ có title  </title>", "https://a.com");
  assert.equal(m2.title, "Chỉ có title");
  assert.equal(m2.image, "");
  assert.equal(parseMeta('<meta property="og:image" content="javascript:alert(1)">', "https://a.com").image, "");
});

test("chặn địa chỉ mạng nội bộ", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.16.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1", "0.0.0.0"]) {
    assert.ok(isPrivateIp(ip), ip);
  }
  for (const ip of ["8.8.8.8", "172.32.0.1", "142.250.1.1", "2606:4700::1111"]) assert.ok(!isPrivateIp(ip), ip);
});

test("khóa mẫu: khoảng 30 khóa, link https không trùng, đủ chủ đề, có cả tiếng Việt và tiếng Anh, SQL đã sinh lại", () => {
  assert.ok(SEED_COURSES.length >= 30);
  const keys = new Set(SEED_COURSES.map((c) => urlKey(c.url)));
  assert.equal(keys.size, SEED_COURSES.length);
  for (const c of SEED_COURSES) assert.ok(c.url.startsWith("https://") && validUrl(c.url), c.url);
  const topics = new Set(SEED_COURSES.map((c) => c.topic));
  for (const t of ["Lập trình", "Dữ liệu", "Tiếng Anh", "Kỹ năng mềm", "Excel/Office", "Thiết kế", "Kinh tế"]) assert.ok(topics.has(t), t);
  assert.ok(SEED_COURSES.some((c) => c.language === "vi") && SEED_COURSES.some((c) => c.language === "en"));
  const sql = readFileSync(new URL("../supabase/05b-khoa-hoc-mau.sql", import.meta.url), "utf8");
  for (const c of SEED_COURSES) assert.ok(sql.includes(`'${c.url}'`), "05b thiếu " + c.url);
});

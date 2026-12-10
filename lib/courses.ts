// Khu Khóa học: kiểu dữ liệu và các hàm xử lý thuần (lọc, sắp xếp, chuẩn hóa link, kiểm tra bình luận).
// Các quy tắc chuẩn hóa link và kiểm tra bình luận ở đây phải GIỐNG với supabase/05-khoa-hoc.sql
// (máy chủ mới là nơi quyết định; bản ở đây chỉ để báo trước cho người dùng và để kiểm thử).

export const TOPICS = [
  "Lập trình",
  "Dữ liệu",
  "Tiếng Anh",
  "Kỹ năng mềm",
  "Excel/Office",
  "Thiết kế",
  "Kinh tế",
  "Khác",
] as const;
export const LEVELS = ["Cơ bản", "Trung cấp", "Nâng cao"] as const;
export const LANGS: { value: "vi" | "en"; label: string }[] = [
  { value: "vi", label: "Tiếng Việt" },
  { value: "en", label: "Tiếng Anh" },
];

export type Level = (typeof LEVELS)[number];
export type CourseStatus = "pending" | "approved" | "hidden";

export interface Course {
  id: string;
  title: string;
  platform: string;
  url: string;
  topic: string;
  level: Level;
  is_free: boolean;
  language: "vi" | "en";
  hours: number | null;
  description: string;
  syllabus: unknown;
  image_url: string;
  status: CourseStatus;
  submitted_by: string | null;
  rating_avg: number;
  rating_count: number;
  created_at: string;
}

export type NewCourse = Pick<
  Course,
  "title" | "platform" | "url" | "topic" | "level" | "is_free" | "language" | "hours" | "description" | "image_url"
>;

export type ReviewStatus = "visible" | "pending" | "hidden";

export interface Review {
  id: string;
  course_id: string;
  user_id: string;
  author_name: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  report_count: number;
  created_at: string;
  updated_at: string;
}

export interface Filters {
  q: string;
  topics: string[]; // rỗng = mọi chủ đề
  levels: string[]; // rỗng = mọi trình độ
  fee: "all" | "free" | "paid";
  langs: string[]; // rỗng = mọi ngôn ngữ
  sort: "rating" | "newest" | "hours_asc" | "hours_desc";
}

export const EMPTY_FILTERS: Filters = { q: "", topics: [], levels: [], fee: "all", langs: [], sort: "rating" };

/** Bỏ dấu tiếng Việt, chữ thường: "Tiếng Việt" -> "tieng viet". Dùng cho tìm kiếm. */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function filterCourses(list: Course[], f: Filters): Course[] {
  const words = fold(f.q).split(/\s+/).filter(Boolean);
  const out = list.filter((c) => {
    if (f.topics.length && !f.topics.includes(c.topic)) return false;
    if (f.levels.length && !f.levels.includes(c.level)) return false;
    if (f.fee === "free" && !c.is_free) return false;
    if (f.fee === "paid" && c.is_free) return false;
    if (f.langs.length && !f.langs.includes(c.language)) return false;
    if (words.length) {
      const hay = fold(`${c.title} ${c.platform} ${c.topic} ${c.description}`);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  return sortCourses(out, f.sort);
}

export function sortCourses(list: Course[], sort: Filters["sort"]): Course[] {
  const a = [...list];
  const byTitle = (x: Course, y: Course) => x.title.localeCompare(y.title, "vi");
  if (sort === "rating") {
    a.sort((x, y) => y.rating_avg - x.rating_avg || y.rating_count - x.rating_count || byTitle(x, y));
  } else if (sort === "newest") {
    a.sort((x, y) => y.created_at.localeCompare(x.created_at) || byTitle(x, y));
  } else {
    // Khóa không ghi thời lượng luôn nằm cuối
    const dir = sort === "hours_asc" ? 1 : -1;
    a.sort((x, y) => {
      if (x.hours == null && y.hours == null) return byTitle(x, y);
      if (x.hours == null) return 1;
      if (y.hours == null) return -1;
      return (x.hours - y.hours) * dir || byTitle(x, y);
    });
  }
  return a;
}

/**
 * Khóa so sánh link để phát hiện trùng. GIỐNG hàm public.course_url_key trong SQL:
 * bỏ khoảng trắng hai đầu, bỏ phần #..., bỏ http(s):// và www., bỏ dấu / ở cuối, chữ thường.
 */
export function urlKey(u: string): string {
  return u
    .trim()
    .replace(/#.*$/, "")
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/** Link hợp lệ để đề xuất: http/https, có tên miền có dấu chấm. */
export function validUrl(u: string): boolean {
  try {
    const x = new URL(u.trim());
    return (x.protocol === "http:" || x.protocol === "https:") && x.hostname.includes(".");
  } catch {
    return false;
  }
}

/** Bình luận có link không. GIỐNG phần kiểm tra link trong public.review_needs_check. */
export function hasLink(t: string): boolean {
  return /(https?:\/\/|www\.)/i.test(t) || /[a-z0-9-]+\.(com|net|org|vn|io|xyz|info|me|ly|co|gg|link|top|site)(\W|$)/i.test(t);
}

/** Chuẩn hóa để dò từ cấm: chữ thường, dấu câu/khoảng trắng gộp thành 1 khoảng trắng, có khoảng trắng 2 đầu. */
export function wordText(t: string): string {
  return " " + t.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, " ").trim() + " ";
}

/** Có chứa từ cấm (khớp nguyên từ, không khớp một phần của từ khác). */
export function hasBannedWord(t: string, banned: string[]): boolean {
  const text = wordText(t);
  return banned.some((w) => {
    const k = wordText(w).trim();
    return k !== "" && text.includes(" " + k + " ");
  });
}

/** Trạng thái bình luận khi gửi: chứa từ cấm hoặc link thì chờ duyệt. */
export function reviewStatusFor(comment: string, banned: string[]): ReviewStatus {
  const c = comment.trim();
  if (!c) return "visible";
  return hasBannedWord(c, banned) || hasLink(c) ? "pending" : "visible";
}

export const MAX_COMMENTS_PER_HOUR = 10;
export const REPORTS_TO_HIDE = 3;

/** Đoán tên nền tảng từ tên miền. */
export function platformFromUrl(u: string): string {
  let host = "";
  try {
    host = new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
  const known: [RegExp, string][] = [
    [/(^|\.)youtube\.com$|^youtu\.be$/, "YouTube"],
    [/(^|\.)coursera\.org$/, "Coursera"],
    [/(^|\.)edx\.org$/, "edX"],
    [/(^|\.)udemy\.com$/, "Udemy"],
    [/(^|\.)khanacademy\.org$/, "Khan Academy"],
    [/(^|\.)kaggle\.com$/, "Kaggle"],
    [/(^|\.)freecodecamp\.org$/, "freeCodeCamp"],
    [/(^|\.)microsoft\.com$/, "Microsoft"],
    [/(^|\.)google\.com$|(^|\.)web\.dev$/, "Google"],
    [/(^|\.)mit\.edu$/, "MIT OpenCourseWare"],
    [/(^|\.)harvard\.edu$/, "Harvard"],
    [/(^|\.)canva\.com$/, "Canva"],
    [/(^|\.)fullstack\.edu\.vn$/, "F8"],
    [/(^|\.)vnoi\.info$/, "VNOI"],
  ];
  for (const [re, name] of known) if (re.test(host)) return name;
  const parts = host.split(".");
  const base = parts.length >= 2 ? parts[parts.length - 2] : host;
  return base ? base[0].toUpperCase() + base.slice(1) : "";
}

export function starText(n: number): string {
  const r = Math.round(n);
  return "★".repeat(r) + "☆".repeat(5 - r);
}

export function feeLabel(c: Pick<Course, "is_free">): string {
  return c.is_free ? "Miễn phí" : "Có phí";
}

export function langLabel(l: string): string {
  return LANGS.find((x) => x.value === l)?.label ?? l;
}

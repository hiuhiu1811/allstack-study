// Đọc/ghi dữ liệu khu Khóa học. Chế độ thử (chưa có Supabase): chỉ xem được thư viện mẫu, không ghi.

import { supabase } from "./supabase.ts";
import { SEED_COURSES } from "./course-seed.ts";
import type { Course, CourseStatus, NewCourse, Review } from "./courses.ts";

export const DEMO_MSG = "Chế độ thử chưa nối cơ sở dữ liệu nên chưa lưu được. Khi cài xong Supabase, mục này sẽ dùng được.";

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

const DEMO_COURSES: Course[] = SEED_COURSES.map((c, i) => ({
  ...c,
  id: "demo-" + (i + 1),
  image_url: "",
  syllabus: null,
  status: "approved",
  submitted_by: null,
  rating_avg: 0,
  rating_count: 0,
  created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(),
}));

export type Role = "admin" | "moderator" | "member" | "guest";

export interface StaffRow { id: string; email: string; display_name: string; role: "admin" | "moderator" }
export interface QueueReview extends Review { course_title: string }

export const courseStore = {
  /** Các khóa đã duyệt (thư viện). */
  async listApproved(): Promise<Course[]> {
    if (!supabase) return DEMO_COURSES;
    const { data, error } = await supabase.from("courses").select("*").eq("status", "approved");
    fail(error);
    return (data ?? []).map(fixNum);
  },

  async get(id: string): Promise<Course | null> {
    if (!supabase) return DEMO_COURSES.find((c) => c.id === id) ?? null;
    const { data, error } = await supabase.from("courses").select("*").eq("id", id).maybeSingle();
    fail(error);
    return data ? fixNum(data) : null;
  },

  /** Khóa do chính mình đề xuất (mọi trạng thái). */
  async listMine(userId: string): Promise<Course[]> {
    if (!supabase) return [];
    const { data, error } = await supabase.from("courses").select("*").eq("submitted_by", userId).order("created_at", { ascending: false });
    fail(error);
    return (data ?? []).map(fixNum);
  },

  async listByStatus(status: CourseStatus): Promise<Course[]> {
    if (!supabase) return [];
    const { data, error } = await supabase.from("courses").select("*").eq("status", status).order("created_at");
    fail(error);
    return (data ?? []).map(fixNum);
  },

  async setStatus(ids: string | string[], status: CourseStatus): Promise<void> {
    if (!supabase) throw new Error(DEMO_MSG);
    const { error } = await supabase.from("courses").update({ status }).in("id", Array.isArray(ids) ? ids : [ids]);
    fail(error);
  },

  async remove(id: string): Promise<void> {
    if (!supabase) throw new Error(DEMO_MSG);
    const { error } = await supabase.from("courses").delete().eq("id", id);
    fail(error);
  },

  /** Link đã có trong thư viện chưa (kể cả đang chờ duyệt). */
  async findByUrl(url: string): Promise<{ id: string; title: string; status: CourseStatus } | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.rpc("course_by_url", { u: url });
    fail(error);
    return (data as { id: string; title: string; status: CourseStatus }[] | null)?.[0] ?? null;
  },

  async suggest(c: NewCourse): Promise<void> {
    if (!supabase) throw new Error(DEMO_MSG);
    const { error } = await supabase.from("courses").insert(c);
    if (error && /courses_url_key|duplicate/i.test(error.message)) throw new Error("Link này đã có trong thư viện (hoặc đang chờ duyệt).");
    fail(error);
  },

  // ---------- Đánh giá ----------
  async listReviews(courseId: string): Promise<Review[]> {
    if (!supabase) return [];
    const { data, error } = await supabase.from("course_reviews").select("*").eq("course_id", courseId).order("updated_at", { ascending: false });
    fail(error);
    return (data ?? []) as Review[];
  },

  async saveReview(courseId: string, rating: number, comment: string, existingId?: string): Promise<Review> {
    if (!supabase) throw new Error(DEMO_MSG);
    const q = existingId
      ? supabase.from("course_reviews").update({ rating, comment }).eq("id", existingId)
      : supabase.from("course_reviews").insert({ course_id: courseId, rating, comment });
    const { data, error } = await q.select("*").single();
    fail(error);
    return data as Review;
  },

  async deleteReview(id: string): Promise<void> {
    if (!supabase) throw new Error(DEMO_MSG);
    const { error } = await supabase.from("course_reviews").delete().eq("id", id);
    fail(error);
  },

  async report(reviewId: string, reason: string): Promise<void> {
    if (!supabase) throw new Error(DEMO_MSG);
    const { error } = await supabase.from("review_reports").insert({ review_id: reviewId, reason });
    if (error && /duplicate|review_reports_pkey/i.test(error.message)) throw new Error("Bạn đã báo cáo bình luận này rồi.");
    fail(error);
  },

  /** Hàng chờ kiểm duyệt: "pending" = bình luận chờ duyệt, "reported" = bị báo cáo. */
  async reviewQueue(kind: "pending" | "reported"): Promise<QueueReview[]> {
    if (!supabase) return [];
    let q = supabase.from("course_reviews").select("*, courses(title)");
    q = kind === "pending" ? q.eq("status", "pending") : q.gt("report_count", 0);
    const { data, error } = await q.order("updated_at");
    fail(error);
    return (data ?? []).map((r: Review & { courses: { title: string } | null }) => ({ ...r, course_title: r.courses?.title ?? "" }));
  },

  async moderateReview(id: string, action: "approve" | "hide" | "delete"): Promise<void> {
    if (!supabase) throw new Error(DEMO_MSG);
    const { error } = await supabase.rpc("moderate_review", { p_id: id, p_action: action });
    fail(error);
  },

  // ---------- Vai trò ----------
  async myRole(): Promise<Role> {
    if (!supabase) return "guest";
    const { data, error } = await supabase.rpc("my_role");
    if (error) return "member"; // chưa chạy 05-khoa-hoc.sql
    return (data as Role) ?? "member";
  },

  async listStaff(): Promise<StaffRow[]> {
    if (!supabase) return [];
    const { data, error } = await supabase.rpc("list_staff");
    fail(error);
    return (data ?? []) as StaffRow[];
  },

  async setRole(email: string, role: "admin" | "moderator" | "member"): Promise<string> {
    if (!supabase) throw new Error(DEMO_MSG);
    const { data, error } = await supabase.rpc("set_user_role", { p_email: email, p_role: role });
    fail(error);
    return String(data ?? "Đã cập nhật");
  },

  // ---------- Từ cấm ----------
  async bannedWords(): Promise<string[]> {
    if (!supabase) return [];
    const { data, error } = await supabase.from("banned_words").select("word").order("word");
    fail(error);
    return (data ?? []).map((r: { word: string }) => r.word);
  },

  async addBannedWord(word: string): Promise<void> {
    if (!supabase) throw new Error(DEMO_MSG);
    const { error } = await supabase.from("banned_words").insert({ word: word.trim().toLowerCase() });
    if (error && /duplicate/i.test(error.message)) throw new Error("Từ này đã có.");
    fail(error);
  },

  async removeBannedWord(word: string): Promise<void> {
    if (!supabase) throw new Error(DEMO_MSG);
    const { error } = await supabase.from("banned_words").delete().eq("word", word);
    fail(error);
  },
};

// Postgres trả kiểu numeric dưới dạng chuỗi
function fixNum(c: Record<string, unknown>): Course {
  return {
    ...(c as unknown as Course),
    hours: c.hours == null ? null : Number(c.hours),
    rating_avg: Number(c.rating_avg ?? 0),
    rating_count: Number(c.rating_count ?? 0),
  };
}

// Sinh file supabase/05b-khoa-hoc-mau.sql từ lib/course-seed.ts.
// Chạy: node --experimental-strip-types scripts/tao-khoa-hoc-mau.ts > supabase/05b-khoa-hoc-mau.sql
import { SEED_COURSES } from "../lib/course-seed.ts";

const q = (s: string) => "'" + s.replace(/'/g, "''") + "'";
const rows = SEED_COURSES.map((c) =>
  `  (${[q(c.title), q(c.platform), q(c.url), q(c.topic), q(c.level), String(c.is_free), q(c.language), c.hours == null ? "null" : String(c.hours), q(c.description)].join(", ")})`,
);
console.log(`-- AllStack, phần 4A: ${SEED_COURSES.length} khóa học mẫu (khóa có thật, link công khai).
-- File này được sinh tự động từ lib/course-seed.ts (scripts/tao-khoa-hoc-mau.ts). Muốn sửa danh sách thì sửa file đó rồi sinh lại.
-- Chạy SAU 05-khoa-hoc.sql. Chạy lại nhiều lần không sao: khóa đã có (cùng link) thì bỏ qua.
-- Tất cả ở trạng thái "chờ duyệt": vào /quan-tri/duyet để duyệt cho hiện trong Thư viện.
-- Thời lượng (giờ) là ước lượng để sắp xếp.

insert into public.courses (title, platform, url, topic, level, is_free, language, hours, description, status, submitted_by)
select v.title, v.platform, v.url, v.topic, v.level, v.is_free, v.language, v.hours, v.description, 'pending', null
from (values
${rows.join(",\n")}
) as v(title, platform, url, topic, level, is_free, language, hours, description)
on conflict (url_key) do nothing;`);

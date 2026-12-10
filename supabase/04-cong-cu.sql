-- AllStack, phần 3: Công cụ Word — mẫu quy định trình bày của các trường.
-- Cách dùng: Supabase > SQL Editor > New query > dán toàn bộ file này > Run.
-- Chạy lại nhiều lần không sao. Cần chạy 03-pomodoro.sql trước (có hàm is_admin()).
-- Lưu ý: web KHÔNG lưu file Word của người dùng; bảng này chỉ chứa thông số quy định.

create table if not exists public.word_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0), -- tên trường / tên mẫu
  spec jsonb not null default '{}'::jsonb,                    -- thông số (lề, font, cỡ chữ...)
  created_at timestamptz not null default now()
);
alter table public.word_templates enable row level security;

-- Ai cũng đọc được (kể cả chưa đăng nhập); chỉ quản trị viên được thêm/sửa/xóa.
drop policy if exists "word_templates ai cung doc" on public.word_templates;
create policy "word_templates ai cung doc" on public.word_templates for select using (true);
drop policy if exists "word_templates admin them" on public.word_templates;
create policy "word_templates admin them" on public.word_templates for insert with check (public.is_admin());
drop policy if exists "word_templates admin sua" on public.word_templates;
create policy "word_templates admin sua" on public.word_templates for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "word_templates admin xoa" on public.word_templates;
create policy "word_templates admin xoa" on public.word_templates for delete using (public.is_admin());

-- Mẫu "Mặc định" (giống quy định có sẵn trên web). Đã có thì giữ nguyên.
insert into public.word_templates (name, spec) values (
  'Mặc định',
  '{
    "marginLeft": 3, "marginRight": 2, "marginTop": 2, "marginBottom": 2,
    "font": "Times New Roman", "size": 13, "lineSpacing": 1.5, "firstLine": 1, "spaceAfter": 6,
    "align": "both", "tableSize": 13,
    "h1": {"size": 14, "bold": true, "italic": false, "caps": true, "align": "center"},
    "h2": {"size": 13, "bold": true, "italic": false, "caps": false, "align": "left"},
    "h3": {"size": 13, "bold": true, "italic": true, "caps": false, "align": "left"},
    "chapterNewPage": true, "captionSep": ":", "pageNumberAlign": "center", "frontRoman": "lowerRoman"
  }'::jsonb
) on conflict (name) do nothing;

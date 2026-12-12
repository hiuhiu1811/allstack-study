-- AllStack, phần 5B: Google Drive của nhóm và thống kê đóng góp.
-- Cách dùng: Supabase > SQL Editor > New query > dán toàn bộ file này > Run.
-- Chạy lại nhiều lần không sao. Cần chạy 06-nhom.sql trước.

-- ============ 1. Khóa Drive của từng người (CHỈ máy chủ đọc được) ============
-- Refresh token Google (quyền drive.file) của người đã bấm "Kết nối Drive".
create table if not exists public.drive_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  google_email text not null default '',
  refresh_token text not null,
  scope text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.drive_tokens enable row level security; -- không có policy: chỉ khóa service_role (máy chủ) đọc/ghi
revoke all on public.drive_tokens from anon, authenticated;

-- ============ 2. Thư mục Drive của nhóm ============
create table if not exists public.group_drive (
  group_id uuid primary key references public.groups(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade, -- người có Drive chứa thư mục (trưởng nhóm lúc tạo)
  folder_id text not null,
  folder_name text not null default '',
  subfolders jsonb not null default '{}'::jsonb, -- {"tham_khao": id, "nhap": id, "nop": id, "bien_ban": id}
  created_at timestamptz not null default now()
);
alter table public.group_drive enable row level security;
drop policy if exists "drive nhom: thanh vien xem" on public.group_drive;
create policy "drive nhom: thanh vien xem" on public.group_drive for select using (public.is_group_member(group_id));
revoke insert, update, delete on public.group_drive from anon, authenticated;

-- Quyền chỉnh sửa đã cấp trên thư mục nhóm cho từng thành viên (để thu hồi khi rời nhóm).
-- Cố ý KHÔNG nối khóa ngoại tới auth.users: người xóa tài khoản vẫn còn dòng này để máy chủ thu hồi quyền.
create table if not exists public.group_drive_perms (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null,
  email text not null,
  permission_id text not null,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.group_drive_perms enable row level security; -- chỉ máy chủ
revoke all on public.group_drive_perms from anon, authenticated;

-- ============ 3. Danh sách file của nhóm ============
create table if not exists public.group_files (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  file_id text not null,
  name text not null default '',
  mime_type text not null default '',
  web_view_link text not null default '',
  folder_key text not null default '',          -- thư mục con đã chọn khi tạo (tham_khao, nhap, nop, bien_ban) hoặc '' nếu chọn từ Drive
  created_by_web boolean not null default false, -- true = tạo bằng nút "Tạo tài liệu mới"
  access_user_id uuid references auth.users(id) on delete set null, -- dùng khóa Drive của ai để đọc file này
  added_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default now(),
  modified_time timestamptz,
  last_editor text not null default '',
  unique (group_id, file_id)
);
create index if not exists group_files_recent on public.group_files (group_id, modified_time desc nulls last);
alter table public.group_files enable row level security;
drop policy if exists "file nhom: thanh vien xem" on public.group_files;
create policy "file nhom: thanh vien xem" on public.group_files for select using (public.is_group_member(group_id));
revoke insert, update, delete on public.group_files from anon, authenticated; -- thêm/bớt đi qua máy chủ (/api/drive)

-- ============ 4. Số liệu đóng góp đã lấy từ Google (để không gọi Google liên tục) ============
create table if not exists public.group_contrib_cache (
  group_id uuid primary key references public.groups(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  refreshed_at timestamptz not null default now()
);
alter table public.group_contrib_cache enable row level security;
drop policy if exists "dong gop: thanh vien xem" on public.group_contrib_cache;
create policy "dong gop: thanh vien xem" on public.group_contrib_cache for select using (public.is_group_member(group_id));
revoke insert, update, delete on public.group_contrib_cache from anon, authenticated;

-- ============ 5. Ghi lại lúc việc nhóm được đánh dấu Xong (để biết xong đúng hạn hay trễ) ============
alter table public.group_tasks add column if not exists done_at timestamptz;
create or replace function public.group_task_done_at()
returns trigger language plpgsql as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
    new.done_at := now();
  elsif new.status <> 'done' then
    new.done_at := null;
  else
    new.done_at := old.done_at; -- trạng thái không đổi thì giữ nguyên, không cho sửa tay
  end if;
  return new;
end;
$$;
drop trigger if exists group_tasks_done_at on public.group_tasks;
create trigger group_tasks_done_at before insert or update on public.group_tasks
  for each row execute function public.group_task_done_at();

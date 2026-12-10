-- AllStack, phần 5A: Nhóm — thành viên, link mời, phân công việc, vote giờ họp.
-- Cách dùng: Supabase > SQL Editor > New query > dán toàn bộ file này > Run.
-- Chạy lại nhiều lần không sao. Cần chạy schema.sql và 02-nen-tang.sql trước.

-- ============ 1. Nhóm và thành viên ============
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  description text not null default '',
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('leader', 'member')),
  display_name text not null default '', -- chép từ hồ sơ lúc vào nhóm để các thành viên thấy tên nhau
  email text not null default '',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user on public.group_members (user_id);

create table if not exists public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  email text, -- null = link mời ai cũng dùng được; có email = chỉ người có email đó
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);
create index if not exists group_invites_group on public.group_invites (group_id);

-- Hàm kiểm tra quyền (security definer để chính sách RLS không tự gọi lại mình)
create or replace function public.is_group_member(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = gid and user_id = auth.uid());
$$;
create or replace function public.is_group_leader(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = gid and user_id = auth.uid() and role = 'leader');
$$;
grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.is_group_leader(uuid) to authenticated;

-- Người tạo nhóm tự thành trưởng nhóm
create or replace function public.group_add_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.group_members (group_id, user_id, role, display_name, email)
  select new.id, new.owner_id, 'leader', coalesce(p.display_name, ''), coalesce(p.email, '')
  from (select 1) x left join public.profiles p on p.id = new.owner_id
  on conflict (group_id, user_id) do update set role = 'leader';
  return new;
end;
$$;
drop trigger if exists groups_add_owner on public.groups;
create trigger groups_add_owner after insert on public.groups
  for each row execute function public.group_add_owner();

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;

drop policy if exists "nhom: thanh vien xem" on public.groups;
create policy "nhom: thanh vien xem" on public.groups for select using (public.is_group_member(id) or owner_id = auth.uid());
drop policy if exists "nhom: tao" on public.groups;
create policy "nhom: tao" on public.groups for insert with check (owner_id = auth.uid());
drop policy if exists "nhom: truong nhom sua" on public.groups;
create policy "nhom: truong nhom sua" on public.groups for update using (public.is_group_leader(id)) with check (public.is_group_leader(id));
drop policy if exists "nhom: truong nhom xoa" on public.groups;
create policy "nhom: truong nhom xoa" on public.groups for delete using (public.is_group_leader(id));

drop policy if exists "thanh vien: xem cung nhom" on public.group_members;
create policy "thanh vien: xem cung nhom" on public.group_members for select using (public.is_group_member(group_id));
-- Trưởng nhóm xóa thành viên; ai cũng tự rời nhóm được
drop policy if exists "thanh vien: xoa" on public.group_members;
create policy "thanh vien: xoa" on public.group_members for delete using (public.is_group_leader(group_id) or user_id = auth.uid());
-- Trưởng nhóm đổi vai trò (cử thêm trưởng nhóm)
drop policy if exists "thanh vien: doi vai tro" on public.group_members;
create policy "thanh vien: doi vai tro" on public.group_members for update using (public.is_group_leader(group_id)) with check (public.is_group_leader(group_id));
revoke insert, update on public.group_members from anon, authenticated;
grant select, delete on public.group_members to authenticated;
grant update (role) on public.group_members to authenticated;

drop policy if exists "loi moi: thanh vien xem" on public.group_invites;
create policy "loi moi: thanh vien xem" on public.group_invites for select using (public.is_group_member(group_id));
drop policy if exists "loi moi: thanh vien tao" on public.group_invites;
create policy "loi moi: thanh vien tao" on public.group_invites for insert with check (public.is_group_member(group_id) and created_by = auth.uid());
drop policy if exists "loi moi: xoa" on public.group_invites;
create policy "loi moi: xoa" on public.group_invites for delete using (public.is_group_leader(group_id) or created_by = auth.uid());

-- Xem trước lời mời (tên nhóm) khi mở link, trước khi tham gia
create or replace function public.invite_info(p_code text)
returns table (group_id uuid, group_name text, email text, expired boolean, already boolean)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, i.email, i.expires_at < now(),
         exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid())
  from public.group_invites i join public.groups g on g.id = i.group_id
  where i.code = p_code;
$$;
grant execute on function public.invite_info(text) to authenticated;

-- Tham gia nhóm bằng mã mời. Trả về id nhóm.
create or replace function public.join_group(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  inv public.group_invites%rowtype;
  me uuid := auth.uid();
  my_email text;
begin
  if me is null then raise exception 'Bạn cần đăng nhập.'; end if;
  select * into inv from public.group_invites where code = p_code;
  if not found then raise exception 'Link mời không đúng hoặc đã bị xóa.'; end if;
  if inv.expires_at < now() then raise exception 'Link mời đã hết hạn. Nhờ trưởng nhóm tạo link mới.'; end if;
  select coalesce(email, '') into my_email from auth.users where id = me;
  if inv.email is not null and lower(inv.email) <> lower(my_email) then
    raise exception 'Lời mời này dành cho email %, không phải tài khoản bạn đang đăng nhập.', inv.email;
  end if;
  insert into public.group_members (group_id, user_id, role, display_name, email)
  select inv.group_id, me, 'member', coalesce(p.display_name, ''), coalesce(nullif(p.email, ''), my_email)
  from (select 1) x left join public.profiles p on p.id = me
  on conflict (group_id, user_id) do nothing;
  -- Lời mời theo email chỉ dùng một lần
  if inv.email is not null then delete from public.group_invites where id = inv.id; end if;
  return inv.group_id;
end;
$$;
grant execute on function public.join_group(text) to authenticated;

-- Lời mời gửi tới email của tôi (hiện ở trang "Nhóm của tôi")
create or replace function public.my_invites()
returns table (code text, group_id uuid, group_name text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.code, g.id, g.name, i.expires_at
  from public.group_invites i join public.groups g on g.id = i.group_id
  where i.email is not null and i.expires_at > now()
    and lower(i.email) = lower((select email from auth.users where id = auth.uid()))
    and not exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid());
$$;
grant execute on function public.my_invites() to authenticated;

-- ============ 2. Phân công việc ============
create table if not exists public.group_tasks (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null default '',
  assignee_id uuid references auth.users(id) on delete set null,
  assigned_on date not null default current_date,
  due_date date,
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  remind text not null default '1d_morning' check (remind in ('none', '3d', '1d', 'morning', '1d_morning')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists group_tasks_group on public.group_tasks (group_id, created_at desc);
create index if not exists group_tasks_assignee on public.group_tasks (assignee_id, due_date);

alter table public.group_tasks enable row level security;
drop policy if exists "viec: thanh vien xem" on public.group_tasks;
create policy "viec: thanh vien xem" on public.group_tasks for select using (public.is_group_member(group_id));
drop policy if exists "viec: thanh vien them" on public.group_tasks;
create policy "viec: thanh vien them" on public.group_tasks for insert with check (public.is_group_member(group_id) and created_by = auth.uid());
drop policy if exists "viec: thanh vien sua" on public.group_tasks;
create policy "viec: thanh vien sua" on public.group_tasks for update using (public.is_group_member(group_id)) with check (public.is_group_member(group_id));
drop policy if exists "viec: thanh vien xoa" on public.group_tasks;
create policy "viec: thanh vien xoa" on public.group_tasks for delete using (public.is_group_member(group_id));

-- ============ 3. Vote giờ họp ============
create table if not exists public.meeting_polls (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null default 'Họp nhóm',
  week_start date not null,              -- Thứ 2 của tuần cần họp
  day_start integer not null default 7 check (day_start between 0 and 23),
  day_end integer not null default 22 check (day_end between 1 and 24),
  duration_minutes integer not null default 60 check (duration_minutes between 30 and 480),
  tz text not null default 'Asia/Ho_Chi_Minh',
  location text not null default '',
  status text not null default 'open' check (status in ('open', 'closed')),
  final_slot integer,                    -- ô bắt đầu đã chốt (0..167 = ngày*24 + giờ)
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (day_start < day_end)
);
create index if not exists meeting_polls_group on public.meeting_polls (group_id, created_at desc);

-- Mỗi ô 1 tiếng: slot = thứ tự ngày trong tuần (0 = Thứ 2) * 24 + giờ
create table if not exists public.poll_votes (
  poll_id uuid not null references public.meeting_polls(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  slot integer not null check (slot between 0 and 167),
  level text not null check (level in ('free', 'maybe')),
  primary key (poll_id, user_id, slot)
);

create or replace function public.poll_group(pid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select group_id from public.meeting_polls where id = pid;
$$;
grant execute on function public.poll_group(uuid) to authenticated;

alter table public.meeting_polls enable row level security;
alter table public.poll_votes enable row level security;

drop policy if exists "vote hop: thanh vien xem" on public.meeting_polls;
create policy "vote hop: thanh vien xem" on public.meeting_polls for select using (public.is_group_member(group_id));
drop policy if exists "vote hop: thanh vien tao" on public.meeting_polls;
create policy "vote hop: thanh vien tao" on public.meeting_polls for insert
  with check (public.is_group_member(group_id) and created_by = auth.uid() and status = 'open' and final_slot is null);
-- Chỉ trưởng nhóm sửa/xóa cuộc vote (chốt đi qua hàm finalize_poll bên dưới)
drop policy if exists "vote hop: truong nhom sua" on public.meeting_polls;
create policy "vote hop: truong nhom sua" on public.meeting_polls for update using (public.is_group_leader(group_id)) with check (public.is_group_leader(group_id));
drop policy if exists "vote hop: truong nhom xoa" on public.meeting_polls;
create policy "vote hop: truong nhom xoa" on public.meeting_polls for delete using (public.is_group_leader(group_id));

drop policy if exists "phieu: thanh vien xem" on public.poll_votes;
create policy "phieu: thanh vien xem" on public.poll_votes for select using (public.is_group_member(public.poll_group(poll_id)));
drop policy if exists "phieu: tu vote" on public.poll_votes;
create policy "phieu: tu vote" on public.poll_votes for insert with check (user_id = auth.uid() and public.is_group_member(public.poll_group(poll_id)));
drop policy if exists "phieu: tu sua" on public.poll_votes;
create policy "phieu: tu sua" on public.poll_votes for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "phieu: tu xoa" on public.poll_votes;
create policy "phieu: tu xoa" on public.poll_votes for delete using (user_id = auth.uid());

-- Khung bận (chỉ giờ bắt đầu/kết thúc, KHÔNG có tiêu đề) của các thành viên cùng nhóm
create or replace function public.group_busy(gid uuid, from_at timestamptz, to_at timestamptz)
returns table (user_id uuid, start_at timestamptz, end_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_group_member(gid) then raise exception 'Bạn không ở trong nhóm này.'; end if;
  return query
    select e.user_id, e.start_at, coalesce(e.end_at, e.start_at + interval '1 hour')
    from public.events e
    where e.user_id in (select m.user_id from public.group_members m where m.group_id = gid)
      and not e.cancelled and not e.all_day
      and e.start_at < to_at and coalesce(e.end_at, e.start_at + interval '1 hour') > from_at;
end;
$$;
grant execute on function public.group_busy(uuid, timestamptz, timestamptz) to authenticated;

-- Buổi họp đã chốt được ghi vào lịch (bảng events) của từng thành viên, đánh dấu bằng cột này
alter table public.events add column if not exists poll_id uuid references public.meeting_polls(id) on delete set null;
create index if not exists events_poll on public.events (poll_id);

-- Trưởng nhóm chốt: ghi buổi họp (loại 'hop') vào lịch mọi thành viên. Chốt lại thì thay buổi cũ.
create or replace function public.finalize_poll(pid uuid, p_slot integer)
returns integer language plpgsql security definer set search_path = public as $$
declare
  p public.meeting_polls%rowtype;
  g public.groups%rowtype;
  s timestamptz;
  n integer;
begin
  select * into p from public.meeting_polls where id = pid;
  if not found then raise exception 'Không thấy cuộc vote.'; end if;
  if not public.is_group_leader(p.group_id) then raise exception 'Chỉ trưởng nhóm mới chốt được lịch họp.'; end if;
  if p_slot is null or p_slot < 0 or p_slot > 167 then raise exception 'Giờ chốt không hợp lệ.'; end if;
  select * into g from public.groups where id = p.group_id;
  s := ((p.week_start + (p_slot / 24))::timestamp + make_interval(hours => p_slot % 24)) at time zone p.tz;
  delete from public.events where poll_id = pid;
  insert into public.events (user_id, title, start_at, end_at, all_day, location, note, kind, remind_minutes, poll_id)
  select m.user_id, p.title || ' (' || g.name || ')', s, s + make_interval(mins => p.duration_minutes), false,
         p.location, 'Lịch họp nhóm đã chốt trên AllStack.', 'hop', 60, pid
  from public.group_members m where m.group_id = p.group_id;
  get diagnostics n = row_count;
  update public.meeting_polls set status = 'closed', final_slot = p_slot where id = pid;
  return n;
end;
$$;
grant execute on function public.finalize_poll(uuid, integer) to authenticated;

-- ============ 4. Bật Realtime cho bảng phiếu vote ============
alter table public.poll_votes replica identity full;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'poll_votes') then
    alter publication supabase_realtime add table public.poll_votes;
  end if;
exception when others then
  raise notice 'Chưa bật được Realtime cho poll_votes: vào Database > Publications > supabase_realtime bật bảng poll_votes. Lỗi: %', sqlerrm;
end $$;

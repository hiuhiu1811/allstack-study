-- AllStack, phần 4A: Khóa học (thư viện, đánh giá, đề xuất, kiểm duyệt).
-- Cần chạy 02-nen-tang.sql TRƯỚC (bảng profiles, hàm is_admin).
-- Cách dùng: Supabase > SQL Editor > New query > dán toàn bộ file này > Run.
-- Chạy lại nhiều lần không sao. Không làm mất dữ liệu cũ.
-- Mọi quy tắc (từ cấm, link, báo cáo, giới hạn bình luận) nằm ở đây nên không lách được từ trình duyệt.

-- ============ 1. Vai trò ============
-- Kiểm duyệt viên: role = 'moderator'. Quản trị viên cũng có mọi quyền của kiểm duyệt viên.
create or replace function public.is_moderator()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.is_admin() then
    return true;
  end if;
  return exists (select 1 from public.profiles where id = auth.uid() and role = 'moderator');
end;
$$;
grant execute on function public.is_moderator() to anon, authenticated;

-- Vai trò của chính mình: 'admin' | 'moderator' | 'member' | 'guest'
create or replace function public.my_role()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return 'guest'; end if;
  if public.is_admin() then return 'admin'; end if;
  if public.is_moderator() then return 'moderator'; end if;
  return 'member';
end;
$$;
grant execute on function public.my_role() to anon, authenticated;

-- ============ 2. Khóa học ============
-- Khóa so sánh link để phát hiện trùng (giống hàm urlKey trong lib/courses.ts)
create or replace function public.course_url_key(u text)
returns text
language sql
immutable
as $$
  select lower(regexp_replace(regexp_replace(regexp_replace(btrim(coalesce(u, '')), '#.*$', ''), '^https?://(www\.)?', '', 'i'), '/+$', ''));
$$;

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 200),
  platform text not null default '' check (char_length(platform) <= 80),
  url text not null check (url ~* '^https?://' and char_length(url) <= 1000),
  url_key text generated always as (public.course_url_key(url)) stored,
  topic text not null default 'Khác' check (char_length(topic) <= 60),
  level text not null default 'Cơ bản' check (level in ('Cơ bản', 'Trung cấp', 'Nâng cao')),
  is_free boolean not null default true,
  language text not null default 'vi' check (language in ('vi', 'en')),
  hours numeric(6, 1) check (hours is null or (hours > 0 and hours <= 5000)),
  description text not null default '' check (char_length(description) <= 2000),
  syllabus jsonb,
  image_url text not null default '' check (char_length(image_url) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  submitted_by uuid references auth.users(id) on delete set null default auth.uid(),
  rating_avg numeric(3, 2) not null default 0,
  rating_count integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists courses_url_key on public.courses (url_key);
create index if not exists courses_status on public.courses (status);

alter table public.courses enable row level security;
-- Ai cũng xem được khóa đã duyệt; người đề xuất xem được khóa của mình; kiểm duyệt viên xem tất cả
drop policy if exists "xem khoa hoc" on public.courses;
create policy "xem khoa hoc" on public.courses for select
  using (status = 'approved' or submitted_by = auth.uid() or public.is_moderator());
-- Thành viên đề xuất khóa mới (luôn ở trạng thái chờ duyệt)
drop policy if exists "de xuat khoa hoc" on public.courses;
create policy "de xuat khoa hoc" on public.courses for insert to authenticated
  with check (submitted_by = auth.uid() and status = 'pending');
drop policy if exists "kiem duyet sua khoa hoc" on public.courses;
create policy "kiem duyet sua khoa hoc" on public.courses for update
  using (public.is_moderator()) with check (public.is_moderator());
drop policy if exists "kiem duyet xoa khoa hoc" on public.courses;
create policy "kiem duyet xoa khoa hoc" on public.courses for delete using (public.is_moderator());

revoke insert, update, delete on public.courses from anon, authenticated;
grant select on public.courses to anon, authenticated;
-- Người đề xuất chỉ điền được các cột thông tin (không tự đặt trạng thái, điểm)
grant insert (title, platform, url, topic, level, is_free, language, hours, description, syllabus, image_url)
  on public.courses to authenticated;
-- Kiểm duyệt viên sửa thông tin và trạng thái (RLS ở trên chặn người khác)
grant update (title, platform, url, topic, level, is_free, language, hours, description, syllabus, image_url, status)
  on public.courses to authenticated;
grant delete on public.courses to authenticated;

-- Giới hạn đề xuất: tối đa 20 khóa/ngày/người (kiểm duyệt viên không giới hạn)
create or replace function public.courses_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_moderator() then
    if (select count(*) from public.courses
        where submitted_by = auth.uid() and created_at > now() - interval '1 day') >= 20 then
      raise exception 'Bạn đã đề xuất 20 khóa trong 24 giờ. Vui lòng thử lại sau.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists courses_before_insert on public.courses;
create trigger courses_before_insert before insert on public.courses
  for each row execute function public.courses_before_insert();

-- Kiểm tra link đã có trong thư viện chưa (kể cả khóa đang chờ duyệt của người khác)
create or replace function public.course_by_url(u text)
returns table (id uuid, title text, status text)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.title, c.status from public.courses c where c.url_key = public.course_url_key(u) limit 1;
$$;
grant execute on function public.course_by_url(text) to anon, authenticated;

-- ============ 3. Từ cấm ============
create table if not exists public.banned_words (
  word text primary key check (char_length(word) between 1 and 60),
  created_at timestamptz not null default now()
);
alter table public.banned_words enable row level security;
drop policy if exists "kiem duyet xem tu cam" on public.banned_words;
create policy "kiem duyet xem tu cam" on public.banned_words for select using (public.is_moderator());
drop policy if exists "admin them tu cam" on public.banned_words;
create policy "admin them tu cam" on public.banned_words for insert with check (public.is_admin());
drop policy if exists "admin xoa tu cam" on public.banned_words;
create policy "admin xoa tu cam" on public.banned_words for delete using (public.is_admin());
revoke all on public.banned_words from anon;
grant select, insert, delete on public.banned_words to authenticated;

insert into public.banned_words (word) values
  ('đm'), ('dm'), ('đmm'), ('dmm'), ('địt'), ('lồn'), ('cặc'), ('buồi'), ('đéo'), ('vcl'), ('vkl'), ('clgt'),
  ('fuck'), ('shit'), ('bitch')
on conflict (word) do nothing;

-- Chuẩn hóa chữ để dò từ cấm theo nguyên từ (giống wordText trong lib/courses.ts)
create or replace function public.word_text(t text)
returns text
language sql
immutable
as $$
  select ' ' || btrim(regexp_replace(lower(coalesce(t, '')), '[[:space:][:punct:]]+', ' ', 'g')) || ' ';
$$;

-- Bình luận cần duyệt khi có từ cấm hoặc có link
create or replace function public.review_needs_check(t text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  norm text := public.word_text(t);
begin
  if t ~* '(https?://|www\.)' or t ~* '[a-z0-9-]+\.(com|net|org|vn|io|xyz|info|me|ly|co|gg|link|top|site)(\W|$)' then
    return true;
  end if;
  return exists (
    select 1 from public.banned_words w
    where btrim(public.word_text(w.word)) <> ''
      and position(' ' || btrim(public.word_text(w.word)) || ' ' in norm) > 0
  );
end;
$$;

-- ============ 4. Đánh giá và bình luận ============
-- Mỗi người một đánh giá cho mỗi khóa (sửa được). status: visible = hiện, pending = chờ duyệt, hidden = ẩn.
create table if not exists public.course_reviews (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  author_name text not null default '',
  rating integer not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 2000),
  status text not null default 'visible' check (status in ('visible', 'pending', 'hidden')),
  report_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, user_id)
);
create index if not exists course_reviews_course on public.course_reviews (course_id);
create index if not exists course_reviews_status on public.course_reviews (status);

-- Nhật ký bình luận để giới hạn 10 bình luận/giờ/người (chỉ hàm hệ thống dùng)
create table if not exists public.comment_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists comment_log_user_at on public.comment_log (user_id, at);
alter table public.comment_log enable row level security; -- không có policy: trình duyệt không đọc/ghi được

alter table public.course_reviews enable row level security;
drop policy if exists "xem danh gia" on public.course_reviews;
create policy "xem danh gia" on public.course_reviews for select
  using (status = 'visible' or user_id = auth.uid() or public.is_moderator());
drop policy if exists "viet danh gia" on public.course_reviews;
create policy "viet danh gia" on public.course_reviews for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.courses c where c.id = course_id and c.status = 'approved')
  );
drop policy if exists "sua danh gia cua minh" on public.course_reviews;
create policy "sua danh gia cua minh" on public.course_reviews for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "xoa danh gia" on public.course_reviews;
create policy "xoa danh gia" on public.course_reviews for delete
  using (user_id = auth.uid() or public.is_moderator());

revoke insert, update, delete on public.course_reviews from anon, authenticated;
grant select on public.course_reviews to anon, authenticated;
grant insert (course_id, rating, comment) on public.course_reviews to authenticated;
grant update (rating, comment) on public.course_reviews to authenticated; -- trạng thái chỉ đổi qua hàm moderate_review
grant delete on public.course_reviews to authenticated;

-- Khi viết/sửa: điền tên, giới hạn số bình luận, quyết định hiện ngay hay chờ duyệt
create or replace function public.reviews_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  changed boolean;
begin
  if tg_op = 'INSERT' then
    new.report_count := 0;
    new.created_at := now();
    select coalesce(nullif(p.display_name, ''), 'Thành viên') into new.author_name
      from public.profiles p where p.id = new.user_id;
    new.author_name := coalesce(new.author_name, 'Thành viên');
    changed := true;
  else
    changed := new.comment is distinct from old.comment;
  end if;
  new.comment := btrim(coalesce(new.comment, ''));
  new.updated_at := now();

  if changed and new.comment <> '' then
    if (select count(*) from public.comment_log
        where user_id = new.user_id and at > now() - interval '1 hour') >= 10 then
      raise exception 'Bạn đã gửi 10 bình luận trong 1 giờ. Vui lòng thử lại sau.';
    end if;
    insert into public.comment_log (user_id) values (new.user_id);
  end if;

  if changed then
    if new.comment <> '' and public.review_needs_check(new.comment) then
      new.status := 'pending';
    elsif tg_op = 'UPDATE' and old.status = 'hidden' then
      new.status := 'pending'; -- bình luận đã bị ẩn, sửa lại thì phải duyệt lại
    else
      new.status := 'visible';
    end if;
  elsif tg_op = 'UPDATE' then
    new.status := old.status;
  end if;
  return new;
end;
$$;
drop trigger if exists reviews_before_write on public.course_reviews;
create trigger reviews_before_write before insert or update of rating, comment on public.course_reviews
  for each row execute function public.reviews_before_write();

-- Tính lại điểm trung bình của khóa (không tính đánh giá bị ẩn)
create or replace function public.refresh_course_rating(cid uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.courses c set
    rating_avg = coalesce((select round(avg(r.rating)::numeric, 2) from public.course_reviews r where r.course_id = cid and r.status <> 'hidden'), 0),
    rating_count = (select count(*) from public.course_reviews r where r.course_id = cid and r.status <> 'hidden')
  where c.id = cid;
$$;
revoke execute on function public.refresh_course_rating(uuid) from public, anon, authenticated;

create or replace function public.reviews_after_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_course_rating(old.course_id);
    return old;
  end if;
  perform public.refresh_course_rating(new.course_id);
  return new;
end;
$$;
drop trigger if exists reviews_after_change on public.course_reviews;
create trigger reviews_after_change after insert or update or delete on public.course_reviews
  for each row execute function public.reviews_after_change();

-- ============ 5. Báo cáo bình luận ============
create table if not exists public.review_reports (
  review_id uuid not null references public.course_reviews(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  reason text not null default '' check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (review_id, user_id)
);
alter table public.review_reports enable row level security;
drop policy if exists "xem bao cao" on public.review_reports;
create policy "xem bao cao" on public.review_reports for select
  using (user_id = auth.uid() or public.is_moderator());
drop policy if exists "gui bao cao" on public.review_reports;
create policy "gui bao cao" on public.review_reports for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.course_reviews r where r.id = review_id and r.user_id <> auth.uid())
  );
revoke all on public.review_reports from anon;
revoke insert, update, delete on public.review_reports from authenticated;
grant select on public.review_reports to authenticated;
grant insert (review_id, reason) on public.review_reports to authenticated;

-- Đếm số báo cáo; đủ 3 người báo cáo thì tự ẩn bình luận
create or replace function public.reports_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  select count(*) into n from public.review_reports where review_id = new.review_id;
  update public.course_reviews
     set report_count = n,
         status = case when n >= 3 and status = 'visible' then 'hidden' else status end
   where id = new.review_id;
  return new;
end;
$$;
drop trigger if exists reports_after_insert on public.review_reports;
create trigger reports_after_insert after insert on public.review_reports
  for each row execute function public.reports_after_insert();

-- ============ 6. Kiểm duyệt bình luận ============
-- action: 'approve' (hiện, xóa các báo cáo), 'hide' (ẩn), 'delete' (xóa hẳn)
create or replace function public.moderate_review(p_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_moderator() then
    raise exception 'Chỉ kiểm duyệt viên hoặc quản trị viên mới làm được việc này.';
  end if;
  if p_action = 'approve' then
    delete from public.review_reports where review_id = p_id;
    update public.course_reviews set status = 'visible', report_count = 0 where id = p_id;
  elsif p_action = 'hide' then
    update public.course_reviews set status = 'hidden' where id = p_id;
  elsif p_action = 'delete' then
    delete from public.course_reviews where id = p_id;
  else
    raise exception 'Thao tác không hợp lệ: %', p_action;
  end if;
end;
$$;
revoke execute on function public.moderate_review(uuid, text) from public, anon;
grant execute on function public.moderate_review(uuid, text) to authenticated;

-- ============ 7. Quản lý vai trò (chỉ quản trị viên) ============
create or replace function public.list_staff()
returns table (id uuid, email text, display_name text, role text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Chỉ quản trị viên mới xem được danh sách này.';
  end if;
  return query
    select p.id, p.email, p.display_name,
           case when p.role = 'admin' or exists (select 1 from public.admins a where a.user_id = p.id) then 'admin' else p.role end
    from public.profiles p
    where p.role in ('admin', 'moderator') or exists (select 1 from public.admins a where a.user_id = p.id)
    order by 4, p.email;
end;
$$;
revoke execute on function public.list_staff() from public, anon;
grant execute on function public.list_staff() to authenticated;

-- p_role: 'admin' | 'moderator' | 'member' (member = thu hồi quyền)
create or replace function public.set_user_role(p_email text, p_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid;
begin
  if not public.is_admin() then
    raise exception 'Chỉ quản trị viên mới cấp hoặc thu hồi quyền.';
  end if;
  if p_role not in ('admin', 'moderator', 'member') then
    raise exception 'Vai trò không hợp lệ.';
  end if;
  select id into target from public.profiles where lower(email) = lower(btrim(p_email)) limit 1;
  if target is null then
    raise exception 'Không tìm thấy tài khoản có email %. Người đó cần đăng nhập web ít nhất một lần.', btrim(p_email);
  end if;
  if target = auth.uid() and p_role <> 'admin' then
    raise exception 'Bạn không thể tự thu hồi quyền quản trị của chính mình.';
  end if;
  update public.profiles set role = p_role where id = target;
  if p_role <> 'admin' then
    delete from public.admins where user_id = target;
  end if;
  return 'Đã cập nhật vai trò cho ' || btrim(p_email);
end;
$$;
revoke execute on function public.set_user_role(text, text) from public, anon;
grant execute on function public.set_user_role(text, text) to authenticated;

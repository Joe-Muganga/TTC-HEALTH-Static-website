-- Run once in Supabase > SQL Editor
create table public.staff_profiles (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('admin','staff')),
  created_at timestamptz not null default now());

create function public.is_staff() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.staff_profiles where user_id = auth.uid()) $$;
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.staff_profiles where user_id = auth.uid() and role = 'admin') $$;

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 2 and 200),
  phone text not null check (phone ~ '^\+?[0-9 ]{9,19}$'),
  email text check (char_length(email) <= 200),
  service text not null check (char_length(service) <= 200),
  preferred_date date not null,
  note text check (char_length(note) <= 1000));

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  client_group text not null check (char_length(client_group) <= 50),
  is_anonymous boolean not null default false,
  rating int check (rating between 1 and 5),
  message text not null check (char_length(message) between 1 and 2000),
  name text check (char_length(name) <= 200),
  contact text check (char_length(contact) <= 200),
  check (not is_anonymous or (name is null and contact is null)));

create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('affiliate','invest','ngo','giving','contact','ecosystem')),
  name text not null check (char_length(name) between 2 and 200),
  contact text not null check (char_length(contact) between 5 and 200),
  organisation text check (char_length(organisation) <= 200),
  message text check (char_length(message) <= 2000));

-- Server-controlled values plus a global flood limit
create function public.guard_insert() returns trigger language plpgsql security definer set search_path = '' as $$
declare recent int;
begin
  execute format('select count(*) from public.%I where created_at > now() - interval ''10 minutes''', tg_table_name) into recent;
  if recent >= 30 then raise exception 'Too many submissions, try again later'; end if;
  new.status := 'New'; new.created_at := now(); new.updated_at := now(); new.handled_by := null;
  return new;
end $$;
create function public.touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); new.handled_by := auth.uid(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['appointments','feedback','inquiries'] loop
    execute format('alter table public.%I
      add details jsonb not null default ''{}'' check (pg_column_size(details) < 3000),
      add consent boolean not null check (consent),
      add status text not null default ''New'' check (status in (''New'',''In Progress'',''Resolved'')),
      add handled_by uuid references auth.users on delete set null,
      add created_at timestamptz not null default now(),
      add updated_at timestamptz not null default now()', t);
    execute format('create index on public.%I (created_at desc)', t);
    execute format('create index on public.%I (status)', t);
    execute format('create trigger guard before insert on public.%I for each row execute function public.guard_insert()', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy send on public.%I for insert to anon, authenticated with check (consent)', t);
    execute format('create policy staff_read on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy staff_update on public.%I for update to authenticated using (public.is_staff()) with check (public.is_staff())', t);
    execute format('create policy admin_delete on public.%I for delete to authenticated using (public.is_admin())', t);
  end loop;
end $$;
grant insert (full_name, phone, email, service, preferred_date, note, details, consent) on public.appointments to anon;
grant insert (client_group, is_anonymous, rating, message, name, contact, details, consent) on public.feedback to anon;
grant insert (kind, name, contact, organisation, message, details, consent) on public.inquiries to anon;

create table public.form_links (
  id uuid primary key default gen_random_uuid(), label text not null unique,
  url text not null check (url ~ '^(https://|/[^/])'), is_public boolean not null default true,
  updated_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.site_content (
  key text primary key, value text not null check (char_length(value) <= 2000),
  is_public boolean not null default true,
  updated_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.media (
  id uuid primary key default gen_random_uuid(), title text not null,
  kind text not null check (kind in ('PDF','Video','Image')), path text not null unique,
  placement text, is_public boolean not null default false,
  uploaded_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.media (placement);

do $$ declare t text; begin
  foreach t in array array['form_links','site_content','media'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy public_read on public.%I for select to anon, authenticated using (is_public or public.is_staff())', t);
    execute format('create policy admin_write on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

alter table public.staff_profiles enable row level security;
revoke all on public.staff_profiles from anon, authenticated;
grant select on public.staff_profiles to authenticated;
create policy own_row on public.staff_profiles for select to authenticated using (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('public-media','public-media', true, 52428800, array['image/webp','video/webm','application/pdf']),
  ('private-files','private-files', false, 10485760, array['application/pdf','image/webp']);
create policy staff_read_files on storage.objects for select to authenticated
  using (bucket_id in ('public-media','private-files') and public.is_staff());
create policy admin_files on storage.objects for all to authenticated
  using (bucket_id in ('public-media','private-files') and public.is_admin())
  with check (bucket_id in ('public-media','private-files') and public.is_admin());

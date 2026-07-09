create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  canvas_size integer not null check (canvas_size in (64, 128, 256, 512)),
  style text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  original_image_url text,
  normalized_image_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.animations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  character_id uuid references public.characters(id) on delete set null,
  name text not null,
  direction text not null default 'right',
  fps integer not null default 12 check (fps >= 1 and fps <= 60),
  loop boolean not null default true,
  loop_start integer not null default 0 check (loop_start >= 0),
  loop_end integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.frames (
  id uuid primary key default gen_random_uuid(),
  animation_id uuid not null references public.animations(id) on delete cascade,
  frame_index integer not null check (frame_index >= 0),
  image_url text not null,
  width integer not null,
  height integer not null,
  pivot_x integer not null default 0,
  pivot_y integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.exports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  spritesheet_url text,
  atlas_url text,
  zip_url text,
  format text not null default 'zip',
  created_at timestamptz not null default now()
);

create index if not exists projects_user_id_idx on public.projects(user_id);
create index if not exists characters_project_id_idx on public.characters(project_id);
create index if not exists animations_project_id_idx on public.animations(project_id);
create index if not exists frames_animation_id_idx on public.frames(animation_id);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_touch_updated_at on public.projects;
create trigger projects_touch_updated_at
before update on public.projects
for each row execute function public.touch_updated_at();

drop trigger if exists animations_touch_updated_at on public.animations;
create trigger animations_touch_updated_at
before update on public.animations
for each row execute function public.touch_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.characters enable row level security;
alter table public.animations enable row level security;
alter table public.frames enable row level security;
alter table public.exports enable row level security;

create policy "Users can read their profile" on public.profiles
for select using (auth.uid() = id);

create policy "Users can update their profile" on public.profiles
for update using (auth.uid() = id);

create policy "Users can manage their projects" on public.projects
for all using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can manage project characters" on public.characters
for all using (
  exists (
    select 1 from public.projects
    where projects.id = characters.project_id
    and projects.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.projects
    where projects.id = characters.project_id
    and projects.user_id = auth.uid()
  )
);

create policy "Users can manage project animations" on public.animations
for all using (
  exists (
    select 1 from public.projects
    where projects.id = animations.project_id
    and projects.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.projects
    where projects.id = animations.project_id
    and projects.user_id = auth.uid()
  )
);

create policy "Users can manage animation frames" on public.frames
for all using (
  exists (
    select 1
    from public.animations
    join public.projects on projects.id = animations.project_id
    where animations.id = frames.animation_id
    and projects.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.animations
    join public.projects on projects.id = animations.project_id
    where animations.id = frames.animation_id
    and projects.user_id = auth.uid()
  )
);

create policy "Users can manage project exports" on public.exports
for all using (
  exists (
    select 1 from public.projects
    where projects.id = exports.project_id
    and projects.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.projects
    where projects.id = exports.project_id
    and projects.user_id = auth.uid()
  )
);

insert into storage.buckets (id, name, public)
values ('sprite-assets', 'sprite-assets', true)
on conflict (id) do update set public = excluded.public;

create policy "Users can upload sprite assets" on storage.objects
for insert with check (
  bucket_id = 'sprite-assets'
  and auth.role() = 'authenticated'
);

create policy "Users can read sprite assets" on storage.objects
for select using (bucket_id = 'sprite-assets');

create policy "Users can update sprite assets" on storage.objects
for update using (
  bucket_id = 'sprite-assets'
  and auth.role() = 'authenticated'
);

create policy "Users can delete sprite assets" on storage.objects
for delete using (
  bucket_id = 'sprite-assets'
  and auth.role() = 'authenticated'
);

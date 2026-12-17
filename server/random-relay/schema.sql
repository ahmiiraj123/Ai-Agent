create table if not exists public.voice_relay_rooms (
 id uuid primary key, invite_hash text not null, guest_id uuid,
 expires timestamptz not null default now()+interval '30 minutes', ended boolean not null default false
);
alter table public.voice_relay_rooms
 add column if not exists host_resume text,
 add column if not exists guest_resume text;

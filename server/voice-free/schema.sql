create table if not exists public.voice_relay_rooms (
 id uuid primary key, invite_hash text not null, guest_id uuid,
 expires timestamptz not null default now()+interval '30 minutes', ended boolean not null default false
);

create schema if not exists callroom_random;
revoke all on schema callroom_random from public;
create table if not exists callroom_random.entries(
 client text primary key, pub text not null, seen timestamptz not null default now(), room uuid
);
create table if not exists callroom_random.matches(
 id uuid primary key, host text not null, guest text not null, host_pub text not null, guest_pub text not null,
 offer text, answer text, ended boolean not null default false, expires timestamptz not null default now()+interval '30 minutes'
);
alter table callroom_random.matches add column if not exists fallback boolean not null default false, add column if not exists relay_ready boolean not null default false;
create table if not exists callroom_random.avoid(
 a text not null,b text not null, expires timestamptz not null, primary key(a,b)
);
create table if not exists callroom_random.reports(
 room uuid not null, by_client text not null, subject text not null, reason text not null, created timestamptz not null default now(),primary key(room,by_client)
);
revoke all on all tables in schema callroom_random from public;
create or replace function callroom_random.action(op text, k text, public_key text, rid uuid, value text)
returns jsonb language plpgsql set search_path='' as $$
declare me callroom_random.entries%rowtype; other callroom_random.entries%rowtype; m callroom_random.matches%rowtype; leader boolean;
begin
 if k is null or k!~'^[a-f0-9]{64}$' then return '{"state":"idle"}';end if;
 if op in ('enter','leave','skip','block','report') then perform pg_advisory_xact_lock(15780342);end if;
 if op='enter' then
  if public_key is null or public_key!~'^[A-Za-z0-9_-]{87}$' or rid is null then return '{"state":"idle"}';end if;
  delete from callroom_random.entries where seen<now()-interval '25 seconds' and room is null;
  delete from callroom_random.matches where expires<=now();
  delete from callroom_random.entries where room is not null and seen<now()-interval '31 minutes' and not exists(select 1 from callroom_random.matches where id=room);
  delete from callroom_random.avoid where expires<=now();
  delete from callroom_random.reports where created<now()-interval '30 days';
  select * into me from callroom_random.entries where client=k;
  if me.room is not null and exists(select 1 from callroom_random.matches where id=me.room and not ended) then
   return callroom_random.action('state',k,null,null,null);
  end if;
  if (select count(*) from callroom_random.entries where room is null and seen>now()-interval '25 seconds')>=200
     and not exists(select 1 from callroom_random.entries where client=k) then return '{"state":"busy"}';end if;
  insert into callroom_random.entries(client,pub) values(k,public_key)
  on conflict(client) do update set pub=excluded.pub,seen=now(),room=null;
  select e.* into other from callroom_random.entries e
   where e.client<>k and e.room is null and e.seen>now()-interval '25 seconds'
    and not exists(select 1 from callroom_random.avoid t where t.a=least(k,e.client) and t.b=greatest(k,e.client) and t.expires>now())
   order by random() limit 1 for update;
  if found and (select count(*) from callroom_random.matches where not ended and expires>now())<32 then
   insert into callroom_random.matches(id,host,guest,host_pub,guest_pub) values(rid,other.client,k,other.pub,public_key) on conflict do nothing;
   if found then update callroom_random.entries set room=rid where client in(k,other.client);end if;
  end if;
  return callroom_random.action('state',k,null,null,null);
 end if;
 select * into me from callroom_random.entries where client=k;
 if not found then return '{"state":"idle"}';end if;
 if me.room is null then
  if op='leave' then delete from callroom_random.entries where client=k;return '{"state":"idle"}';end if;
  if me.seen<now()-interval '25 seconds' then return '{"state":"idle"}';end if;
  update callroom_random.entries set seen=now() where client=k and room is null;
  return '{"state":"waiting"}';
 end if;
 select * into m from callroom_random.matches where id=me.room and k in(host,guest) and expires>now();
 if not found or m.ended then return '{"state":"ended"}';end if;
 leader:=m.host=k;
 if op in ('leave','skip','block','report') and rid=m.id then
  if op in ('skip','block','report') then
   insert into callroom_random.avoid values(least(m.host,m.guest),greatest(m.host,m.guest),now()+case when op='skip' then interval '5 minutes' else interval '30 days' end)
   on conflict(a,b) do update set expires=greatest(callroom_random.avoid.expires,excluded.expires);
  end if;
  if op='report' and value in ('harassment','sexual-content','spam','other') then
   insert into callroom_random.reports(room,by_client,subject,reason) values(m.id,k,case when leader then m.guest else m.host end,value) on conflict do nothing;
  end if;
  update callroom_random.matches set ended=true,offer=null,answer=null,expires=now()+interval '5 minutes' where id=m.id;
  return '{"state":"ended"}';
 end if;
 if op='fallback' and rid=m.id then
  update callroom_random.matches set fallback=true where id=m.id and not ended;
  m.fallback:=true;
 end if;
 if op='relay_ready' and rid=m.id and leader and m.fallback then
  update callroom_random.matches set relay_ready=true where id=m.id and not ended;
  m.relay_ready:=true;
 end if;
 if op='publish' and rid=m.id and value is not null and length(value)<=22017 then
  if leader then update callroom_random.matches set offer=value where id=m.id and offer is null and not ended;
  else update callroom_random.matches set answer=value where id=m.id and answer is null and not ended;end if;
 end if;
 return jsonb_build_object('state','matched','room',m.id,'role',case when leader then 'host' else 'guest' end,
  'peerKey',case when leader then m.guest_pub else m.host_pub end,
  'fallback',m.fallback,'relayReady',m.relay_ready,'signal',case when leader then m.answer else m.offer end);
end $$;
revoke all on function callroom_random.action(text,text,text,uuid,text) from public;

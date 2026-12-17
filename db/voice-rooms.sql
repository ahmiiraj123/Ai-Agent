create schema if not exists agent_voice;
revoke all on schema agent_voice from public;
create table if not exists agent_voice.rooms(
 id uuid primary key, host text not null, invite text not null, guest text,
 offer text not null, answer text, started timestamptz not null default statement_timestamp(),
 expires timestamptz not null default statement_timestamp()+interval '30 minutes'
);
revoke all on agent_voice.rooms from public;
create index if not exists agent_voice_expiry_idx on agent_voice.rooms(expires);
alter table agent_voice.rooms add column if not exists host_relay boolean not null default false;
alter table agent_voice.rooms add column if not exists guest_relay boolean not null default false;
create table if not exists agent_voice.relay_quota(day date primary key, issued integer not null);
revoke all on agent_voice.relay_quota from public;
create or replace function agent_voice.room_action(a text, rid uuid, tk text, extra text, ciphertext text)
returns jsonb language plpgsql set search_path='' as $$
declare r agent_voice.rooms%rowtype; used integer; quota_day date := (statement_timestamp() at time zone 'UTC')::date;
begin
 if rid is null or tk is null or tk!~'^[a-f0-9]{64}$' then return null; end if;
 if a in ('start','join') and (extra is null or extra!~'^[a-f0-9]{64}$' or extra=tk or ciphertext is null or length(ciphertext)>22017) then
  return null;
 end if;
 if a='reserve' and (extra is null or extra!~'^[a-f0-9]{64}$' or extra=tk) then return null; end if;
 if a='publish' and (ciphertext is null or length(ciphertext)>22017) then return null; end if;
 if a in ('start','reserve') then
  perform pg_advisory_xact_lock(59211681);
  delete from agent_voice.rooms where expires<=statement_timestamp();
  if (select count(*) from agent_voice.rooms where started>statement_timestamp()-interval '5 minutes')>=120 then return '{"error":"busy"}';end if;
  insert into agent_voice.rooms(id,host,invite,offer) values(rid,tk,extra,coalesce(ciphertext,'')) on conflict do nothing;
  if not found then return null;end if;
  return '{"ok":true}';
 elsif a='publish' then
  update agent_voice.rooms set offer=ciphertext where id=rid and host=tk and offer='' and expires>statement_timestamp();
  if not found then return null;end if;
  return '{"ok":true}';
 elsif a='relay' then
  select * into r from agent_voice.rooms where id=rid and expires>statement_timestamp()
   and ((host=tk and not host_relay) or (invite=tk and guest is null and offer<>'' and not guest_relay)) for update;
  if not found then return null;end if;
  insert into agent_voice.relay_quota(day,issued) values(quota_day,1)
   on conflict(day) do update set issued=agent_voice.relay_quota.issued+1 where agent_voice.relay_quota.issued<40
   returning issued into used;
  if used is null then return '{"error":"busy"}';end if;
  update agent_voice.rooms set host_relay=host_relay or host=tk,guest_relay=guest_relay or invite=tk where id=rid;
  return '{"ok":true}';
 elsif a='join' then
  update agent_voice.rooms set guest=extra,answer=ciphertext where id=rid and invite=tk and extra<>host and offer<>'' and guest is null and expires>statement_timestamp();
  if not found then return null;end if;
  return '{"ok":true}';
 elsif a='read' then
  select * into r from agent_voice.rooms where id=rid and expires>statement_timestamp()
    and (host=tk or guest=tk or (invite=tk and guest is null and offer<>''));
  if not found then return null;end if;
  if r.host=tk then return jsonb_build_object('answer',r.answer);end if;
  if r.guest=tk then return '{"ok":true}';end if;
  return jsonb_build_object('offer',r.offer);
 elsif a='end' then
  -- Close immediately and erase credentials and connection details. Keep only
  -- an unusable room marker for ten minutes, then garbage-collect on a new start.
  update agent_voice.rooms set host='',invite='',guest=null,offer='',answer=null,
    expires=statement_timestamp()+interval '10 minutes' where id=rid and (host=tk or guest=tk);
  if not found then return null;end if;
  return '{"ok":true}';
 end if;
 return null;
end $$;
revoke all on function agent_voice.room_action(text,uuid,text,text,text) from public;

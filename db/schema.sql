-- Apply once with a dedicated migration owner, never as the interactive app role.
-- Only the trusted server login may SET ROLE private_agents_app. It must verify
-- the authenticated subject and bind it transaction-locally before every query.
begin;
create role private_agents_app nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create schema private_agents;
revoke all on schema private_agents from public;
grant usage on schema private_agents to private_agents_app;

create table private_agents.workspaces(
 id uuid primary key default gen_random_uuid(),
 owner_subject text not null unique check(length(owner_subject) between 1 and 256 and owner_subject=btrim(owner_subject)),
 link_slug text not null unique check(link_slug ~ '^[a-z0-9][a-z0-9-]{2,60}$'),
 created_at timestamptz not null default statement_timestamp()
);
create table private_agents.entitlements(
 workspace_id uuid primary key references private_agents.workspaces(id) on delete cascade,
 state text not null default 'inactive' check(state in ('sandbox','active','inactive')),
 expires_at timestamptz
);
create table private_agents.documents(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references private_agents.workspaces(id) on delete cascade,
 filename text not null check(length(btrim(filename)) between 1 and 180 and filename !~ '[[:cntrl:]]'),
 content_type text not null check(content_type in ('text/plain','application/pdf')),
 storage_key text generated always as (workspace_id::text||'/'||id::text) stored,
 created_at timestamptz not null default statement_timestamp(),
 unique(workspace_id,id)
);
create table private_agents.document_chunks(
 workspace_id uuid not null,
 document_id uuid not null,
 ordinal integer not null check(ordinal between 0 and 4999),
 body text not null check(length(btrim(body)) between 1 and 4000),
 page integer check(page between 1 and 1000),
 terms tsvector generated always as (to_tsvector('pg_catalog.simple',body)) stored,
 primary key(workspace_id,document_id,ordinal),
 foreign key(workspace_id,document_id) references private_agents.documents(workspace_id,id) on delete cascade
);
create index private_agents_chunk_terms on private_agents.document_chunks using gin(terms);
create table private_agents.conversations(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references private_agents.workspaces(id) on delete cascade,
 created_at timestamptz not null default statement_timestamp(),
 unique(workspace_id,id)
);
create table private_agents.messages(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 conversation_id uuid not null,
 speaker text not null check(speaker in ('user','assistant')),
 body text not null check(length(btrim(body)) between 1 and 12000),
 created_at timestamptz not null default statement_timestamp(),
 unique(workspace_id,id),
 foreign key(workspace_id,conversation_id) references private_agents.conversations(workspace_id,id) on delete cascade
);
create index private_agents_messages_conversation on private_agents.messages(workspace_id,conversation_id,created_at,id);
create table private_agents.message_citations(
 workspace_id uuid not null,
 message_id uuid not null,
 document_id uuid not null,
 chunk_ordinal integer not null,
 primary key(workspace_id,message_id,document_id,chunk_ordinal),
 foreign key(workspace_id,message_id) references private_agents.messages(workspace_id,id) on delete cascade,
 foreign key(workspace_id,document_id,chunk_ordinal) references private_agents.document_chunks(workspace_id,document_id,ordinal) on delete cascade
);
create index private_agents_citations_chunk on private_agents.message_citations(workspace_id,document_id,chunk_ordinal);
alter table private_agents.workspaces enable row level security;
alter table private_agents.entitlements enable row level security;

create function private_agents.my_workspace()
returns table(workspace_id uuid,link_slug text,entitled boolean,state text)
language sql stable security definer set search_path='' as $$
 select w.id,w.link_slug,
   coalesce(e.state in ('sandbox','active') and (e.expires_at is null or e.expires_at>statement_timestamp()),false),
   coalesce(e.state,'inactive')
 from private_agents.workspaces w
 left join private_agents.entitlements e on e.workspace_id=w.id
 where w.owner_subject=nullif(current_setting('private_agents.actor_id',true),'')
$$;
revoke all on function private_agents.my_workspace() from public;
grant execute on function private_agents.my_workspace() to private_agents_app;
create policy read_own_workspace on private_agents.workspaces for select to private_agents_app
 using(owner_subject=nullif(current_setting('private_agents.actor_id',true),''));
grant select(id,link_slug,created_at) on private_agents.workspaces to private_agents_app;

do $$
declare table_name text;
begin
 foreach table_name in array array['documents','document_chunks','conversations','messages','message_citations'] loop
  execute format('alter table private_agents.%I enable row level security',table_name);
  execute format('alter table private_agents.%I force row level security',table_name);
  execute format('create policy own_entitled_workspace on private_agents.%I to private_agents_app using(workspace_id=(select w.workspace_id from private_agents.my_workspace() w where w.entitled)) with check(workspace_id=(select w.workspace_id from private_agents.my_workspace() w where w.entitled))',table_name);
  execute format('grant select,insert,delete on private_agents.%I to private_agents_app',table_name);
 end loop;
end $$;

create function private_agents.search_chunks(question text,result_limit integer default 6)
returns table(document_id uuid,filename text,ordinal integer,page integer,body text,rank real)
language sql stable security invoker set search_path='' as $$
 with query as (select websearch_to_tsquery('pg_catalog.simple',left(question,700)) terms)
 select d.id,d.filename,c.ordinal,c.page,c.body,ts_rank_cd(c.terms,q.terms)
 from query q cross join private_agents.document_chunks c
 join private_agents.documents d on d.workspace_id=c.workspace_id and d.id=c.document_id
 where d.workspace_id=(select w.workspace_id from private_agents.my_workspace() w where w.entitled)
   and numnode(q.terms)>0 and c.terms @@ q.terms
 order by 6 desc,d.id,c.ordinal
 limit greatest(1,least(coalesce(result_limit,6),15))
$$;
revoke all on function private_agents.search_chunks(text,integer) from public;
grant execute on function private_agents.search_chunks(text,integer) to private_agents_app;
commit;

-- The database of the hosted study. Paste the whole file into the SQL editor of the project. It can be run again safely.
--
-- Two callers:
--   anon          the participant site. It can start with an invite, read what one person needs, save that person's answers, erase them.
--   service_role  the operator, from their own computer (deploy/study.mjs).
-- Tables live in the schema `study`, which the web interface does not show. Only the ps_ functions at the end are open.

create schema if not exists study;

create table if not exists study.studies(
 id text primary key, study jsonb not null, bundle jsonb not null, predictions jsonb not null default '[]',
 n bigint generated always as identity);
create table if not exists study.media(sha text primary key, type text not null, data bytea not null);
-- One invite per study. `hourly` is how many people may start in any hour.
create table if not exists study.invites(
 study text primary key references study.studies on delete cascade, token text not null unique,
 hourly integer not null check(hourly>0), open boolean not null);
-- When people started, without their code, so that starting and erasing again still counts.
create table if not exists study.starts(study text not null references study.studies on delete cascade, at bigint not null);
create index if not exists starts_study on study.starts(study, at);
create table if not exists study.participants(
 code text primary key, handle text not null unique, study text not null references study.studies on delete cascade,
 list integer not null, dropped boolean not null default false, answered integer not null default 0, seen bigint not null,
 n bigint generated always as identity);
create index if not exists participants_study on study.participants(study);
create table if not exists study.answers(
 code text not null references study.participants on delete cascade, position integer not null, data jsonb not null,
 n bigint generated always as identity, primary key(code, position));
create table if not exists study.attention(
 code text primary key references study.participants on delete cascade, data jsonb not null,
 n bigint generated always as identity);
create table if not exists study.recognized(
 code text not null references study.participants on delete cascade, position integer not null,
 answer text not null check(answer in ('yes','no','not_sure')), primary key(code, position));
-- Pairs whose pictures did not load at first. The answers of a study of pairs are in study.answers.
create table if not exists study.failed(
 code text not null references study.participants on delete cascade, position integer not null, primary key(code, position));

-- No policy means no row for anyone but the owner, even if a table were ever opened by mistake.
alter table study.studies enable row level security;
alter table study.media enable row level security;
alter table study.invites enable row level security;
alter table study.starts enable row level security;
alter table study.participants enable row level security;
alter table study.answers enable row level security;
alter table study.attention enable row level security;
alter table study.recognized enable row level security;
alter table study.failed enable row level security;

-- Helpers -----------------------------------------------------------------------------------------------------------

-- Only the operator may say what time it is. Everyone else gets the clock of the database, in milliseconds.
create or replace function study.clock(p_now bigint) returns bigint language sql volatile set search_path='' as $$
 select case when current_setting('role',true)='service_role' and p_now is not null then p_now
  else (extract(epoch from clock_timestamp())*1000)::bigint end
$$;

create or replace function study.whole(v jsonb, low bigint, high bigint) returns boolean language sql immutable set search_path='' as $$
 select coalesce(case when jsonb_typeof(v)='number' then (v#>>'{}')::numeric between low and high and (v#>>'{}')::numeric%1=0 end,false)
$$;

create or replace function study.has_keys(v jsonb, keys text[]) returns boolean language sql immutable set search_path='' as $$
 select coalesce(case when jsonb_typeof(v)='object' then v ?& keys and v-keys='{}'::jsonb end,false)
$$;

-- Expires unfinished places and gives the emptiest list. The lock on the study makes simultaneous starts wait for each other.
create or replace function study.place(p_id text, p_code text, p_handle text, p_now bigint, p_stale bigint) returns jsonb
language plpgsql set search_path='' as $$
declare s study.studies; best integer; used bigint;
begin
 select * into s from study.studies where id=p_id for update;
 if not found or s.study->>'status'<>'frozen' then return '"closed"'; end if;
 update study.participants p set dropped=true
  where p.study=p_id and not p.dropped and p.seen<p_stale and p.answered<jsonb_array_length(s.study->'lists'->p.list);
 select l.i, count(p.code) into best, used
  from generate_series(0,jsonb_array_length(s.study->'lists')-1) l(i)
  left join study.participants p on p.study=p_id and not p.dropped and p.list=l.i
  group by l.i order by 2, 1 limit 1;
 if used>=(s.bundle->>'places')::integer then return '"full"'; end if;
 insert into study.participants(code,handle,study,list,seen) values(p_code,p_handle,p_id,best,p_now);
 return jsonb_build_object('list',best);
end $$;

-- Locks one person for a save and returns them. The study is locked first, as in study.place, so the two never block each other for good,
-- and a study cannot close halfway through a save.
create or replace function study.hold(p_code text) returns study.participants language plpgsql set search_path='' as $$
declare p study.participants;
begin
 perform 1 from study.studies s where s.id=(select x.study from study.participants x where x.code=p_code) for share;
 select * into p from study.participants where code=p_code for update;
 return p;
end $$;

create or replace function study.touch(p_code text, p_now bigint) returns void language sql set search_path='' as $$
 update study.participants set seen=greatest(seen,study.clock(p_now)) where code=p_code
$$;

-- For the participant site --------------------------------------------------------------------------------------------

-- What the site needs to run a study: never a scene name, a credit, a condition or a prediction. Found by its invite while that is on,
-- or by its id, which no participant ever gets. Of a pair the site must know which picture is the edit, to save what was on the left.
-- It never tells the browser, and does not know the budget or what the edit was made for.
create or replace function public.ps_open_study(p_ref text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('study',s.study-'predictions_sha','places',(s.bundle->'places'),'conditions','{}'::jsonb,'predictions','[]'::jsonb,
  'stimuli',(select jsonb_agg(jsonb_build_object('id',x->'id','render_sha',x->'render_sha','track_sha',x->'track_sha',
   'track',case when x->>'track' is not null then 'yes' end)) from jsonb_array_elements(s.bundle->'stimuli') x))
  ||case when s.study ? 'pairs' then jsonb_build_object('pairs',(select jsonb_agg(jsonb_build_object('id',x->'id',
   'source',jsonb_build_object('id',x->'source'->'id'),'edit',jsonb_build_object('id',x->'edit'->'id'))) from jsonb_array_elements(s.bundle->'pairs') x)) else '{}'::jsonb end
 from study.studies s
 where s.study->>'status'<>'draft' and (s.id=p_ref or s.id=(select i.study from study.invites i where i.token=p_ref and i.open))
$$;

create or replace function public.ps_start(p_token text, p_code text, p_handle text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i study.invites; t bigint:=study.clock(null); result jsonb;
begin
 if p_code!~'^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$' or p_handle!~'^[a-f0-9]{32}$' then raise exception 'Invalid start'; end if;
 select * into i from study.invites where token=p_token and open;
 if not found then return '"closed"'; end if;
 perform 1 from study.studies where id=i.study for update;
 delete from study.starts where study=i.study and at<t-3600000;
 if (select count(*) from study.starts where study=i.study)>=i.hourly then return '"busy"'; end if;
 -- One hour without a sign of life, as in server/study/engine.mjs.
 result:=study.place(i.study,p_code,p_handle,t,t-3600000);
 if jsonb_typeof(result)='object' then insert into study.starts values(i.study,t); end if;
 return result;
end $$;

create or replace function public.ps_participant(p_code text default null, p_handle text default null) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('code',p.code,'handle',p.handle,'study',p.study,'list',p.list,'dropped',p.dropped,'answered',p.answered,
  'attention',exists(select 1 from study.attention a where a.code=p.code),
  'recognized',(select count(*) from study.recognized r where r.code=p.code))
 from study.participants p where p.code=p_code or p.handle=p_handle
$$;

create or replace function public.ps_seen(p_code text, p_now bigint default null) returns void
language sql security definer set search_path='' as $$ select study.touch(p_code,p_now) $$;

create or replace function public.ps_media(p_sha text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('type',type,'data',encode(data,'base64')) from study.media where sha=p_sha
$$;

create or replace function public.ps_save_answer(p_record jsonb, p_now bigint default null) returns text
language plpgsql security definer set search_path='' as $$
declare v_code text:=p_record->>'participant'; v_position integer; p study.participants; s jsonb; prior jsonb; questions text[];
begin
 if not study.has_keys(p_record,array['study','participant','list','position','stimulus','answers','audio_ok','ms'])
  or not study.whole(p_record->'position',0,1000) then raise exception 'Invalid answer'; end if;
 v_position:=(p_record->>'position')::integer;
 p:=study.hold(v_code);
 if p.code is null then return 'gone'; end if;
 select data into prior from study.answers where code=v_code and position=v_position;
 if found then
  if prior->'audio_ok'<>p_record->'audio_ok' or prior->'answers'<>p_record->'answers' then return 'conflict'; end if;
  perform study.touch(v_code,p_now);
  return 'same';
 end if;
 if p.dropped then return 'gone'; end if;
 select study into s from study.studies where id=p.study;
 if s->>'status'<>'frozen' then return 'closed'; end if;
 if v_position<>p.answered or v_position>=jsonb_array_length(s->'lists'->p.list) then return 'order'; end if;
 -- Nobody finishes without an attention check. The site asks for it earlier. The operator's tools may load anything.
 if current_setting('role',true) is distinct from 'service_role' and v_position>0 and v_position=jsonb_array_length(s->'lists'->p.list)-1
  and not exists(select 1 from study.attention where code=v_code) then return 'order'; end if;
 -- The site checks all this before. Here it holds for anyone who calls the database directly.
 select array_agg(q) into questions from jsonb_array_elements_text(s->'questions') q;
 if p_record->>'study' is distinct from p.study or p_record->'list'<>to_jsonb(p.list)
  or not (s->'lists'->p.list) @> jsonb_build_array(p_record->'stimulus') or jsonb_typeof(p_record->'stimulus')<>'string'
  or exists(select 1 from study.answers a where a.code=v_code and a.data->'stimulus'=p_record->'stimulus')
  or jsonb_typeof(p_record->'audio_ok')<>'boolean' or not study.whole(p_record->'ms',0,9007199254740991)
  or not study.has_keys(p_record->'answers',questions)
  or exists(select 1 from jsonb_each(p_record->'answers') a where not study.whole(a.value,1,10))
 then raise exception 'Invalid answer'; end if;
 insert into study.answers(code,position,data) values(v_code,v_position,p_record);
 update study.participants set answered=answered+1 where code=v_code;
 perform study.touch(v_code,p_now);
 return 'created';
end $$;

-- The next answer in a study of pairs.
create or replace function public.ps_save_choice(p_record jsonb, p_now bigint default null) returns text
language plpgsql security definer set search_path='' as $$
declare v_code text:=p_record->>'participant'; v_position integer; p study.participants; s jsonb; prior jsonb;
begin
 if not study.has_keys(p_record,array['study','participant','list','position','pair','left','choice','ms'])
  or not study.whole(p_record->'position',0,1000) then raise exception 'Invalid answer'; end if;
 v_position:=(p_record->>'position')::integer;
 p:=study.hold(v_code);
 if p.code is null then return 'gone'; end if;
 select data into prior from study.answers where code=v_code and position=v_position;
 if found then
  if prior->'choice' is distinct from p_record->'choice' then return 'conflict'; end if;
  perform study.touch(v_code,p_now);
  return 'same';
 end if;
 if p.dropped then return 'gone'; end if;
 select study into s from study.studies where id=p.study;
 if s->>'status'<>'frozen' then return 'closed'; end if;
 if v_position<>p.answered or v_position>=jsonb_array_length(s->'lists'->p.list) then return 'order'; end if;
 -- Lists of pairs are in the order in which they are shown, so the pair is known here too.
 if not s ? 'pairs' or p_record->>'study' is distinct from p.study or p_record->'list'<>to_jsonb(p.list)
  or p_record->'pair'<>s->'lists'->p.list->v_position or p_record->'left' not in ('"source"','"edit"')
  or p_record->'choice' not in ('"left"','"right"') or not study.whole(p_record->'ms',0,9007199254740991)
 then raise exception 'Invalid answer'; end if;
 insert into study.answers(code,position,data) values(v_code,v_position,p_record);
 update study.participants set answered=answered+1 where code=v_code;
 perform study.touch(v_code,p_now);
 return 'created';
end $$;

create or replace function public.ps_save_failed(p_code text, p_position integer, p_now bigint default null) returns text
language plpgsql security definer set search_path='' as $$
declare p study.participants; s jsonb;
begin
 p:=study.hold(p_code);
 if p.code is null then return 'gone'; end if;
 if exists(select 1 from study.failed where code=p_code and position=p_position) then
  perform study.touch(p_code,p_now);
  return 'same';
 end if;
 if p.dropped then return 'gone'; end if;
 select study into s from study.studies where id=p.study;
 if s->>'status'<>'frozen' then return 'closed'; end if;
 if not s ? 'pairs' then raise exception 'Invalid answer'; end if;
 if p_position is distinct from p.answered or p_position>=jsonb_array_length(s->'lists'->p.list) then return 'order'; end if;
 insert into study.failed values(p_code,p_position);
 perform study.touch(p_code,p_now);
 return 'created';
end $$;

create or replace function public.ps_save_attention(p_record jsonb, p_now bigint default null) returns text
language plpgsql security definer set search_path='' as $$
declare v_code text:=p_record->>'participant'; p study.participants; prior jsonb; a jsonb:=p_record->'answer'; s jsonb;
begin
 if not study.has_keys(p_record,array['study','participant','position','expected','answer','outcome'])
  or not study.whole(p_record->'position',0,1000) or not study.whole(p_record->'expected',1,10)
  or not (a='null'::jsonb or study.whole(a,1,10))
  or p_record->>'outcome' is distinct from (case when a='null'::jsonb then 'missing' when a=p_record->'expected' then 'passed' else 'failed' end)
 then raise exception 'Invalid answer'; end if;
 p:=study.hold(v_code);
 if p.code is null then return 'gone'; end if;
 select data into prior from study.attention where code=v_code;
 if found then
  if prior<>p_record then return 'conflict'; end if;
  perform study.touch(v_code,p_now);
  return 'same';
 end if;
 if p.dropped then return 'gone'; end if;
 select study into s from study.studies where id=p.study;
 if s->>'status'<>'frozen' then return 'closed'; end if;
 if (p_record->>'position')::integer<>p.answered then return 'order'; end if;
 -- A study of pairs has no attention check.
 if p_record->>'study' is distinct from p.study or s ? 'pairs' then raise exception 'Invalid answer'; end if;
 insert into study.attention(code,data) values(v_code,p_record);
 perform study.touch(v_code,p_now);
 return 'created';
end $$;

create or replace function public.ps_save_recognized(p_code text, p_position integer, p_answer text, p_now bigint default null) returns text
language plpgsql security definer set search_path='' as $$
declare p study.participants; prior text; s jsonb; total integer;
begin
 p:=study.hold(p_code);
 if p.code is null then return 'gone'; end if;
 select answer into prior from study.recognized where code=p_code and position=p_position;
 if found then
  if prior is distinct from p_answer then return 'conflict'; end if;
  perform study.touch(p_code,p_now);
  return 'same';
 end if;
 if p.dropped then return 'gone'; end if;
 select study into s from study.studies where id=p.study;
 total:=jsonb_array_length(s->'lists'->p.list);
 if s ? 'pairs' then raise exception 'Invalid answer'; end if;
 if s->>'status'<>'frozen' then return 'closed'; end if;
 if p.answered<total or p_position>=total or p_position<>(select count(*) from study.recognized where code=p_code) then return 'order'; end if;
 insert into study.recognized values(p_code,p_position,p_answer);
 perform study.touch(p_code,p_now);
 return 'created';
end $$;

-- Whom to credit for the pictures and the music. The titles name places, so nobody gets them before their last answer.
create or replace function public.ps_credits(p_code text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(s.bundle->'credits','[]'::jsonb) from study.participants p join study.studies s on s.id=p.study
 where p.code=p_code and p.answered>=jsonb_array_length(s.study->'lists'->p.list)
  and (s.study ? 'pairs' or (select count(*) from study.recognized r where r.code=p.code)>=jsonb_array_length(s.study->'lists'->p.list))
$$;

-- Everything of this person goes with them.
create or replace function public.ps_withdraw(p_code text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 delete from study.participants where code=p_code;
 return found;
end $$;

-- For the operator only ------------------------------------------------------------------------------------------------

create or replace function public.ps_put_media(p_sha text, p_type text, p_data text) returns void
language sql security definer set search_path='' as $$
 insert into study.media values(p_sha,p_type,decode(p_data,'base64')) on conflict do nothing
$$;

create or replace function public.ps_create_study(p_study jsonb, p_bundle jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 insert into study.studies(id,study,bundle) values(p_study->>'id',p_study,p_bundle) on conflict do nothing;
 return found;
end $$;

create or replace function public.ps_get_study(p_id text) returns jsonb language sql stable security definer set search_path='' as $$
 select s.bundle||jsonb_build_object('study',s.study,'predictions',s.predictions) from study.studies s where s.id=p_id
$$;

create or replace function public.ps_list_studies() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(study order by n),'[]') from study.studies
$$;

create or replace function public.ps_set_predictions(p_id text, p_list jsonb, p_before jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update study.studies set predictions=p_list where id=p_id and predictions=p_before and study->>'status'='draft';
 return found;
end $$;

-- The version before there were credits.
drop function if exists public.ps_freeze(jsonb,jsonb,jsonb);
create or replace function public.ps_freeze(p_study jsonb, p_list jsonb, p_before jsonb, p_credits jsonb default '[]') returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update study.studies set predictions=p_list, bundle=bundle||jsonb_build_object('credits',p_credits), study=study||jsonb_build_object('status','frozen',
   'frozen_at',p_study->'frozen_at','predictions_sha',p_study->'predictions_sha')
  where id=p_study->>'id' and predictions=p_before and study->>'status'='draft';
 return found;
end $$;

create or replace function public.ps_close(p_id text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update study.studies set study=jsonb_set(study,'{status}','"closed"') where id=p_id and study->>'status'='frozen';
 return found;
end $$;

create or replace function public.ps_claim(p_id text, p_code text, p_handle text, p_now bigint, p_stale bigint) returns jsonb
language sql security definer set search_path='' as $$ select study.place(p_id,p_code,p_handle,p_now,p_stale) $$;

create or replace function public.ps_results(p_id text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'participants',(select coalesce(jsonb_agg(jsonb_build_object('code',code,'list',list,'dropped',dropped,'answered',answered) order by n),'[]')
   from study.participants where study=p_id),
  'responses',(select coalesce(jsonb_agg(a.data||case when r.answer is null then '{}'::jsonb else jsonb_build_object('recognized',r.answer) end order by a.n),'[]')
   from study.answers a join study.participants p using(code) left join study.recognized r using(code,position) where p.study=p_id),
  'attention',(select coalesce(jsonb_agg(a.data order by a.n),'[]')
   from study.attention a join study.participants p using(code) where p.study=p_id),
  'failed',(select coalesce(jsonb_agg(jsonb_build_object('participant',f.code,'position',f.position) order by p.n,f.position),'[]')
   from study.failed f join study.participants p using(code) where p.study=p_id))
$$;

-- Reads the invite, and changes what is given. The first call for a study needs a token.
create or replace function public.ps_invite(p_study text, p_token text default null, p_hourly integer default null, p_open boolean default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 update study.invites set token=coalesce(p_token,token), hourly=coalesce(p_hourly,hourly), open=coalesce(p_open,open) where study=p_study;
 if not found and p_token is not null then insert into study.invites values(p_study,p_token,coalesce(p_hourly,30),coalesce(p_open,false)); end if;
 return (select to_jsonb(i) from study.invites i where i.study=p_study);
end $$;

-- Everything about the people of one study, and back again into a study that has nobody yet.
create or replace function public.ps_dump(p_id text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'status',s.study->'status',
  'invite',(select to_jsonb(i) from study.invites i where i.study=s.id),
  'participants',(select coalesce(jsonb_agg(to_jsonb(p) order by p.n),'[]') from study.participants p where p.study=s.id),
  'answers',(select coalesce(jsonb_agg(to_jsonb(a) order by a.n),'[]') from study.answers a join study.participants p using(code) where p.study=s.id),
  'attention',(select coalesce(jsonb_agg(to_jsonb(a) order by a.n),'[]') from study.attention a join study.participants p using(code) where p.study=s.id),
  'recognized',(select coalesce(jsonb_agg(to_jsonb(r)),'[]') from study.recognized r join study.participants p using(code) where p.study=s.id),
  'failed',(select coalesce(jsonb_agg(to_jsonb(f)),'[]') from study.failed f join study.participants p using(code) where p.study=s.id))
 from study.studies s where s.id=p_id
$$;

create or replace function public.ps_load(p_dump jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v_id text:=p_dump->>'id';
begin
 perform 1 from study.studies where id=v_id for update;
 if not found then raise exception 'Publish the study first'; end if;
 if exists(select 1 from study.participants where study=v_id) then raise exception 'This study already has participants'; end if;
 insert into study.participants(code,handle,study,list,dropped,answered,seen)
  select code,handle,v_id,list,dropped,answered,seen from jsonb_populate_recordset(null::study.participants,p_dump->'participants') order by n;
 insert into study.answers(code,position,data)
  select code,position,data from jsonb_populate_recordset(null::study.answers,p_dump->'answers') order by n;
 insert into study.attention(code,data) select code,data from jsonb_populate_recordset(null::study.attention,p_dump->'attention') order by n;
 insert into study.recognized select * from jsonb_populate_recordset(null::study.recognized,p_dump->'recognized');
 -- Backups from before there were studies of pairs have no `failed`.
 insert into study.failed select * from jsonb_populate_recordset(null::study.failed,coalesce(p_dump->'failed','[]'));
 if jsonb_typeof(p_dump->'invite')='object' then
  delete from study.invites where study=v_id;
  insert into study.invites select * from jsonb_populate_record(null::study.invites,p_dump->'invite');
 end if;
 update study.studies set study=jsonb_set(study,'{status}',p_dump->'status') where id=v_id;
 return jsonb_array_length(p_dump->'participants');
end $$;

-- Who may do what --------------------------------------------------------------------------------------------------------
-- Postgres and the host open new functions to everyone by default. So first close all of them, then open them by name.

revoke all on schema study from public, anon, authenticated, service_role;
revoke all on all tables in schema study from public, anon, authenticated, service_role;
revoke all on all sequences in schema study from public, anon, authenticated, service_role;
revoke all on all functions in schema study from public, anon, authenticated, service_role;
do $$
declare f record;
begin
 for f in select p.oid::regprocedure as name, p.proname in ('ps_open_study','ps_start','ps_participant','ps_seen','ps_media',
   'ps_save_answer','ps_save_attention','ps_save_recognized','ps_save_choice','ps_save_failed','ps_credits','ps_withdraw') as guest
  from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'ps\_%'
 loop
  execute format('revoke all on function %s from public, anon, authenticated, service_role',f.name);
  execute format('grant execute on function %s to service_role',f.name);
  if f.guest then execute format('grant execute on function %s to anon',f.name); end if;
 end loop;
end $$;
-- Tells the web interface about the new functions.
notify pgrst, 'reload schema';

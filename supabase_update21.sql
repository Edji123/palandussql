-- update21: Estados (24 h) e Reels na Socializa.
-- ===== Estados =====
create table if not exists public.soc_stories (
  id bigserial primary key,
  uid uuid not null,
  kind text not null check (kind in ('text','image')),
  body text,
  bg text,
  img text,
  created_at timestamptz not null default now()
);
create index if not exists soc_stories_uid_idx on public.soc_stories (uid, created_at desc);
create table if not exists public.soc_story_views (
  sid bigint not null references public.soc_stories(id) on delete cascade,
  uid uuid not null,
  at timestamptz not null default now(),
  primary key (sid, uid)
);
alter table public.soc_stories enable row level security;
alter table public.soc_story_views enable row level security;

create or replace function public.soc_story_post(k text, msg text, col text, pic text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.soc_me(); nid bigint;
begin
  if k not in ('text','image') then raise exception 'tipo inválido' using errcode = '22023'; end if;
  if k = 'text' and length(trim(coalesce(msg,''))) = 0 then raise exception 'escreve algo' using errcode = '22023'; end if;
  if k = 'image' and (pic is null or pic !~ '^data:image/(jpeg|png|webp);base64,' or length(pic) > 450000) then raise exception 'foto inválida' using errcode = '22023'; end if;
  if (select count(*) from public.soc_stories where uid = me and created_at > now() - interval '24 hours') >= 30 then raise exception 'limite de estados por dia' using errcode = '54000'; end if;
  insert into public.soc_stories (uid, kind, body, bg, img)
  values (me, k, left(trim(coalesce(msg,'')), 220), case when col ~ '^#[0-9a-fA-F]{6}$' then col else '#2563eb' end, case when k = 'image' then pic end)
  returning id into nid;
  return json_build_object('id', nid);
end $$;

create or replace function public.soc_stories()
returns json language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.soc_me();
begin
  return coalesce((select json_agg(x order by x.id) from (
    select s.id, s.uid, pr.name, pr.verified, coalesce(sp.av_v, 0) as av, s.kind, s.body, s.bg, (s.img is not null) as has_img, s.created_at as ts,
      exists (select 1 from public.soc_story_views v where v.sid = s.id and v.uid = me) as seen,
      case when s.uid = me then (select count(*) from public.soc_story_views v where v.sid = s.id) end as views
    from public.soc_stories s join public.profiles pr on pr.id = s.uid left join public.soc_profile sp on sp.uid = s.uid
    where s.created_at > now() - interval '24 hours' and (s.uid = me or public.soc_friend(s.uid))
    order by s.id desc limit 200) x), '[]'::json);
end $$;

create or replace function public.soc_story_img(p_sid bigint)
returns text language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.soc_me(); r public.soc_stories;
begin
  select * into r from public.soc_stories where id = p_sid and created_at > now() - interval '24 hours';
  if not found or not (r.uid = me or public.soc_friend(r.uid)) then return null; end if;
  return r.img;
end $$;

create or replace function public.soc_story_seen(p_sid bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.soc_me(); r public.soc_stories;
begin
  select * into r from public.soc_stories where id = p_sid and created_at > now() - interval '24 hours';
  if not found or r.uid = me or not public.soc_friend(r.uid) then return; end if;
  insert into public.soc_story_views (sid, uid) values (p_sid, me) on conflict do nothing;
end $$;

create or replace function public.soc_story_viewers(p_sid bigint)
returns json language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.soc_me();
begin
  if not exists (select 1 from public.soc_stories where id = p_sid and uid = me) then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('uid', v.uid, 'name', pr.name, 'at', v.at) order by v.at desc)
    from public.soc_story_views v join public.profiles pr on pr.id = v.uid where v.sid = p_sid), '[]'::json);
end $$;

create or replace function public.soc_story_del(p_sid bigint)
returns void language plpgsql security definer set search_path = public as $$
begin delete from public.soc_stories where id = p_sid and uid = public.soc_me(); end $$;

-- ===== Reels =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reels', 'reels', true, 4700000, array['video/webm','video/mp4'])
on conflict (id) do nothing;

drop policy if exists "reels leitura" on storage.objects;
create policy "reels leitura" on storage.objects for select using (bucket_id = 'reels');
drop policy if exists "reels escreve" on storage.objects;
create policy "reels escreve" on storage.objects for insert to authenticated
  with check (bucket_id = 'reels' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "reels apaga" on storage.objects;
create policy "reels apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'reels' and (storage.foldername(name))[1] = auth.uid()::text);

create table if not exists public.soc_reels (
  id bigserial primary key,
  uid uuid not null,
  path text not null,
  caption text,
  vis text not null default 'friends' check (vis in ('public','friends','private')),
  dur int,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists soc_reels_idx on public.soc_reels (id desc);
create table if not exists public.soc_reel_likes (rid bigint not null references public.soc_reels(id) on delete cascade, uid uuid not null, primary key (rid, uid));
create table if not exists public.soc_reel_comments (id bigserial primary key, rid bigint not null references public.soc_reels(id) on delete cascade, uid uuid not null, body text not null, created_at timestamptz not null default now());
create table if not exists public.soc_reel_reports (id bigserial primary key, rid bigint not null references public.soc_reels(id) on delete cascade, by_id uuid not null, reason text, created_at timestamptz not null default now(), unique (rid, by_id));
alter table public.soc_reels enable row level security;
alter table public.soc_reel_likes enable row level security;
alter table public.soc_reel_comments enable row level security;
alter table public.soc_reel_reports enable row level security;

create or replace function public.soc_reel_post(p text, cap text, v text default 'friends', d int default 0)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.soc_me(); nid bigint;
begin
  if v not in ('public','friends','private') then raise exception 'privacidade inválida' using errcode = '22023'; end if;
  if p is null or split_part(p, '/', 1) <> me::text or p !~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]{1,80}$' then raise exception 'ficheiro inválido' using errcode = '22023'; end if;
  if (select count(*) from public.soc_reels where uid = me and created_at > now() - interval '24 hours') >= 15 then raise exception 'limite de reels por dia' using errcode = '54000'; end if;
  insert into public.soc_reels (uid, path, caption, vis, dur) values (me, p, left(trim(coalesce(cap,'')), 200), v, least(greatest(coalesce(d,0),0),60)) returning id into nid;
  return json_build_object('id', nid);
end $$;

create or replace function public.soc_reels_list(before_id bigint default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.soc_me();
begin
  return coalesce((select json_agg(x order by x.id desc) from (
    select r.id, r.uid, pr.name, pr.verified, coalesce(sp.av_v, 0) as av, r.path, r.caption, r.vis, r.dur, r.created_at as ts,
      (select count(*) from public.soc_reel_likes l where l.rid = r.id) as likes,
      exists (select 1 from public.soc_reel_likes l where l.rid = r.id and l.uid = me) as liked,
      (select count(*) from public.soc_reel_comments c where c.rid = r.id) as comments
    from public.soc_reels r join public.profiles pr on pr.id = r.uid left join public.soc_profile sp on sp.uid = r.uid
    where (before_id is null or r.id < before_id)
      and (r.uid = me or (not r.hidden and r.vis <> 'private' and (r.vis = 'public' or public.soc_friend(r.uid))))
      and not exists (select 1 from public.soc_reel_reports rp where rp.rid = r.id and rp.by_id = me)
    order by r.id desc limit 20) x), '[]'::json);
end $$;

create or replace function public.soc_reel_like(p_rid bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.soc_me();
begin
  if not exists (select 1 from public.soc_reels r where r.id = p_rid and (r.uid = me or (not r.hidden and r.vis <> 'private' and (r.vis = 'public' or public.soc_friend(r.uid))))) then return; end if;
  if exists (select 1 from public.soc_reel_likes l where l.rid = p_rid and l.uid = me) then delete from public.soc_reel_likes l where l.rid = p_rid and l.uid = me;
  else insert into public.soc_reel_likes (rid, uid) values (p_rid, me); end if;
end $$;

create or replace function public.soc_reel_comments_get(p_rid bigint)
returns json language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.soc_me(); own uuid;
begin
  select uid into own from public.soc_reels where id = p_rid and (uid = me or (not hidden and vis <> 'private' and (vis = 'public' or public.soc_friend(uid))));
  if own is null then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('id', c.id, 'uid', c.uid, 'name', pr.name, 'verified', pr.verified, 'body', c.body, 'ts', c.created_at, 'can_del', (c.uid = me or own = me)) order by c.id)
    from public.soc_reel_comments c join public.profiles pr on pr.id = c.uid where c.rid = p_rid), '[]'::json);
end $$;

create or replace function public.soc_reel_comment(p_rid bigint, msg text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.soc_me();
begin
  if length(trim(coalesce(msg,''))) = 0 then return; end if;
  if not exists (select 1 from public.soc_reels r where r.id = p_rid and (r.uid = me or (not r.hidden and r.vis <> 'private' and (r.vis = 'public' or public.soc_friend(r.uid))))) then return; end if;
  if (select count(*) from public.soc_reel_comments where uid = me and created_at > now() - interval '1 minute') >= 10 then raise exception 'demasiados comentários seguidos' using errcode = '54000'; end if;
  insert into public.soc_reel_comments (rid, uid, body) values (p_rid, me, left(trim(msg), 300));
end $$;

create or replace function public.soc_reel_comment_del(cid bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.soc_me();
begin
  delete from public.soc_reel_comments c where c.id = cid and (c.uid = me or exists (select 1 from public.soc_reels r where r.id = c.rid and r.uid = me));
end $$;

create or replace function public.soc_reel_del(p_rid bigint)
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := public.soc_me(); pth text;
begin
  delete from public.soc_reels where id = p_rid and uid = me returning path into pth;
  return pth;
end $$;

create or replace function public.soc_reel_report(p_rid bigint, reason text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.soc_me();
begin
  insert into public.soc_reel_reports (rid, by_id, reason) values (p_rid, me, left(coalesce(reason,''), 60)) on conflict do nothing;
  if (select count(*) from public.soc_reel_reports x where x.rid = p_rid) >= 3 then update public.soc_reels set hidden = true where id = p_rid; end if;
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'soc_story_post(text,text,text,text)','soc_stories()','soc_story_img(bigint)','soc_story_seen(bigint)','soc_story_viewers(bigint)','soc_story_del(bigint)',
    'soc_reel_post(text,text,text,int)','soc_reels_list(bigint)','soc_reel_like(bigint)','soc_reel_comments_get(bigint)','soc_reel_comment(bigint,text)','soc_reel_comment_del(bigint)','soc_reel_del(bigint)','soc_reel_report(bigint,text)']
  loop execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;

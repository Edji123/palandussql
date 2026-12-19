-- update22: partilhar publicações + estatísticas (pontos/selos) no perfil
alter table public.soc_posts add column if not exists ref bigint;

create or replace function public.soc_share(p_pid bigint, msg text, vis text default 'friends') returns json
language plpgsql security definer set search_path to 'public' as $$
declare me uuid := public.soc_me(); o public.soc_posts; nid bigint; root bigint;
begin
  if vis not in ('public','friends','private') then raise exception 'privacidade inválida' using errcode='22023'; end if;
  select * into o from public.soc_posts where id = p_pid;
  if not found or o.hidden or o.vis <> 'public' then raise exception 'esta publicação não pode ser partilhada' using errcode='42501'; end if;
  root := coalesce(o.ref, o.id);
  if o.ref is not null then
    select * into o from public.soc_posts where id = root;
    if not found or o.hidden or o.vis <> 'public' then raise exception 'esta publicação não pode ser partilhada' using errcode='42501'; end if;
  end if;
  if exists (select 1 from public.soc_posts where uid = me and ref = root) then raise exception 'já partilhaste esta publicação' using errcode='23505'; end if;
  if (select count(*) from public.soc_posts where uid = me and created_at > now() - interval '1 hour') >= 20 then raise exception 'limite de publicações por hora' using errcode='54000'; end if;
  insert into public.soc_posts (uid, body, img, vis, ref) values (me, left(trim(coalesce(msg,'')),800), null, vis, root) returning id into nid;
  return json_build_object('id', nid);
end $$;

create or replace function public.soc_stats(p_uid uuid) returns json
language plpgsql stable security definer set search_path to 'public' as $$
declare me uuid := public.soc_me(); pj jsonb; du record;
begin
  if p_uid <> me and not public.soc_can_prof(p_uid) then return null; end if;
  select pg.data into pj from public.progress pg where pg.user_id = p_uid;
  select dp.pts, dp.w, dp.l, dp.d as dr into du from public.phone_duel_pts dp where dp.user_id = p_uid;
  return json_build_object(
    'pts', coalesce((pj->>'pts')::int,0),
    'game', json_build_object('xp', coalesce((pj->'game'->>'xp')::int,0), 'streak', coalesce((pj->'game'->>'streak')::int,0), 'best', coalesce((pj->'game'->>'best')::int,0),
      'tier', coalesce((pj->'game'->>'tier')::int,0), 'gems', coalesce((pj->'game'->>'gems')::int,0), 'lessons', coalesce((pj->'game'->>'lessons')::int,0),
      'done', coalesce(pj->'game'->'done','{}'::jsonb)),
    'ach', coalesce(pj->'ach','{}'::jsonb),
    'duel', case when du.pts is null then null else json_build_object('pts',du.pts,'w',du.w,'l',du.l,'d',du.dr) end);
end $$;

grant execute on function public.soc_share(bigint,text,text), public.soc_stats(uuid) to authenticated;
revoke execute on function public.soc_share(bigint,text,text), public.soc_stats(uuid) from anon, public;
-- NOTA: soc_feed() e soc_user_posts(uid) também foram recriadas para devolver p.ref e orig (ver migração update22_share_stats no Supabase).

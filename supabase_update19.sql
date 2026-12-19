-- update19: sinalização para chamadas de voz (WebRTC) entre utilizadores do telemóvel virtual.
-- Só acrescenta; não altera nada existente. Seguro de correr mais de uma vez.
create table if not exists public.phone_call_signals (
  id bigserial primary key,
  call_id bigint not null,
  from_id uuid not null,
  kind text not null check (kind in ('offer','answer','ice')),
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists phone_call_signals_call_idx on public.phone_call_signals (call_id, id);
alter table public.phone_call_signals enable row level security;  -- sem políticas: só as funções abaixo acedem

create or replace function public.phone_call_signal(cid bigint, k text, d jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare c public.phone_calls;
begin
  if auth.uid() is null then raise exception 'sem permissão' using errcode = '42501'; end if;
  if k not in ('offer','answer','ice') then raise exception 'tipo inválido'; end if;
  if d is null or octet_length(d::text) > 16000 then raise exception 'sinal inválido'; end if;
  select * into c from public.phone_calls where id = cid and status = 'active' and (from_id = auth.uid() or to_id = auth.uid());
  if not found then return; end if;
  if (select count(*) from public.phone_call_signals where call_id = cid and from_id = auth.uid()) > 200 then return; end if;
  insert into public.phone_call_signals (call_id, from_id, kind, data) values (cid, auth.uid(), k, d);
  delete from public.phone_call_signals where created_at < now() - interval '15 minutes';
end $$;

create or replace function public.phone_call_signals_get(cid bigint, after_id bigint default 0)
returns json language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sem permissão' using errcode = '42501'; end if;
  if not exists (select 1 from public.phone_calls where id = cid and (from_id = auth.uid() or to_id = auth.uid())) then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('id', s.id, 'kind', s.kind, 'data', s.data) order by s.id)
    from public.phone_call_signals s where s.call_id = cid and s.id > after_id and s.from_id <> auth.uid()), '[]'::json);
end $$;

revoke all on function public.phone_call_signal(bigint, text, jsonb) from public, anon;
revoke all on function public.phone_call_signals_get(bigint, bigint) from public, anon;
grant execute on function public.phone_call_signal(bigint, text, jsonb) to authenticated;
grant execute on function public.phone_call_signals_get(bigint, bigint) to authenticated;

-- update20: presença (online = batimento nos últimos 100 s) para o ponto verde/cinzento no telemóvel
create or replace function public.phone_presence(ids uuid[])
returns json language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sem permissão' using errcode = '42501'; end if;
  if ids is null or array_length(ids, 1) is null then return '{}'::json; end if;
  return coalesce((select json_object_agg(p.id::text, (p.signed_in and not p.disabled and p.last_seen > now() - interval '100 seconds'))
    from public.profiles p where p.id = any (ids[1:60])), '{}'::json);
end $$;
revoke all on function public.phone_presence(uuid[]) from public, anon;
grant execute on function public.phone_presence(uuid[]) to authenticated;

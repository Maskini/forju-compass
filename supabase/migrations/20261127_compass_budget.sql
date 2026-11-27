-- Apply once in the EXISTING Supabase project's SQL editor. No visitor content.
-- Idempotent; does not touch existing ForJu tables, policies or stored documents.
begin;
create schema if not exists compass_private;
revoke all on schema compass_private from public, anon, authenticated;
create table if not exists compass_private.ai_policy (
  singleton boolean primary key default true check(singleton),
  daily_micros bigint not null check(daily_micros between 1 and 10000000)
);
insert into compass_private.ai_policy values (true,250000) on conflict do nothing;
create table if not exists compass_private.ai_days (day date primary key, micros bigint not null check(micros>=0));
create table if not exists compass_private.ai_reservations (
  id uuid primary key, day date not null, micros bigint not null, settled boolean not null default false
);
alter table compass_private.ai_policy enable row level security;
alter table compass_private.ai_days enable row level security;
alter table compass_private.ai_reservations enable row level security;
revoke all on all tables in schema compass_private from public, anon, authenticated;

create or replace function public.compass_ai_reserve(p_id uuid,p_micros bigint,p_cap bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d date := (now() at time zone 'UTC')::date; used bigint; ceiling bigint;
begin
  if p_id is null or p_micros is null or p_micros not between 1 and 50000 or p_cap is null or p_cap not between 1 and 10000000 then
    raise exception 'Invalid budget reservation';
  end if;
  select least(daily_micros,p_cap) into strict ceiling from compass_private.ai_policy where singleton;
  insert into compass_private.ai_days values(d,0) on conflict do nothing;
  select micros into used from compass_private.ai_days where day=d for update;
  if used+p_micros>ceiling or exists(select 1 from compass_private.ai_reservations where id=p_id) then
    return jsonb_build_object('denied',true,'day',d,'usedMicros',used);
  end if;
  insert into compass_private.ai_reservations(id,day,micros) values(p_id,d,p_micros);
  update compass_private.ai_days set micros=micros+p_micros where day=d;
  delete from compass_private.ai_reservations where day<d-2;
  delete from compass_private.ai_days where day<d-2;
  return jsonb_build_object('id',p_id,'day',d,'micros',p_micros,'usedMicros',used+p_micros);
end $$;

create or replace function public.compass_ai_settle(p_id uuid,p_actual bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt compass_private.ai_reservations%rowtype; used bigint;
begin
  if p_actual is null or p_actual not between 0 and 10000000 then raise exception 'Invalid budget usage'; end if;
  select * into receipt from compass_private.ai_reservations where id=p_id for update;
  if not found then raise exception 'Unknown reservation'; end if;
  if not receipt.settled then
    update compass_private.ai_days set micros=micros+p_actual-receipt.micros where day=receipt.day;
    update compass_private.ai_reservations set settled=true where id=p_id;
  end if;
  select micros into strict used from compass_private.ai_days where day=receipt.day;
  return jsonb_build_object('settled',not receipt.settled,'day',receipt.day,'usedMicros',used);
end $$;

revoke all on function public.compass_ai_reserve(uuid,bigint,bigint) from public,anon,authenticated;
revoke all on function public.compass_ai_settle(uuid,bigint) from public,anon,authenticated;
grant execute on function public.compass_ai_reserve(uuid,bigint,bigint) to service_role;
grant execute on function public.compass_ai_settle(uuid,bigint) to service_role;
commit;

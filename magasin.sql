begin;
create schema if not exists stock_private;
revoke all on schema stock_private from public, anon, authenticated;
create table if not exists stock_private.admins (id uuid primary key references auth.users(id) on delete cascade);
create table if not exists stock_private.phones (id text primary key, data jsonb not null);
create table if not exists stock_private.imeis (imei text primary key check (imei ~ '^[0-9]{15}$'), phone_id text references stock_private.phones on delete cascade);
create table if not exists stock_private.events (id text primary key, data jsonb not null);
create table if not exists stock_private.version (id boolean primary key check(id), revision bigint not null);
insert into stock_private.version values(true,0) on conflict do nothing;

create or replace function public.shop_read() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select from stock_private.admins where id=auth.uid()) then raise exception 'Accès administrateur requis.'; end if;
  return jsonb_build_object('revision',(select revision from stock_private.version),
    'phones',coalesce((select jsonb_agg(data) from stock_private.phones),'[]'::jsonb),
    'events',coalesce((select jsonb_agg(data) from stock_private.events),'[]'::jsonb));
end $$;

create or replace function public.shop_write(expected bigint, items jsonb, movements jsonb, action text)
returns void language plpgsql security definer set search_path='' as $$
declare item jsonb;
begin
  if not exists(select from stock_private.admins where id=auth.uid()) then raise exception 'Accès administrateur requis.'; end if;
  update stock_private.version set revision=revision+1 where revision=expected;
  if not found then raise exception 'Stock modifié ailleurs. Actualisez la page avant de réessayer.'; end if;
  if action not in ('save','delete','restore') or action is null or jsonb_typeof(items) is distinct from 'array'
     or jsonb_typeof(movements) is distinct from 'array' then raise exception 'Opération invalide.'; end if;
  if action <> 'restore' and (jsonb_array_length(items)<>1 or jsonb_array_length(movements)<>1) then raise exception 'Mouvement invalide.'; end if;
  if action='restore' then delete from stock_private.phones; delete from stock_private.events; end if;
  for item in select value from jsonb_array_elements(items) loop
    if action='delete' then delete from stock_private.phones where id=item->>'id';
    else
      insert into stock_private.phones values(item->>'id',item) on conflict(id) do update set data=excluded.data;
      delete from stock_private.imeis where phone_id=item->>'id';
      insert into stock_private.imeis values(item->>'imei',item->>'id');
      if coalesce(item->>'imei2','')<>'' then insert into stock_private.imeis values(item->>'imei2',item->>'id'); end if;
    end if;
  end loop;
  insert into stock_private.events select value->>'id',value from jsonb_array_elements(movements);
end $$;
revoke all on function public.shop_read(), public.shop_write(bigint,jsonb,jsonb,text) from public,anon;
grant execute on function public.shop_read(), public.shop_write(bigint,jsonb,jsonb,text) to authenticated;
commit;

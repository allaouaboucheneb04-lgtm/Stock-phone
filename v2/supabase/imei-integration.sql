create table public.sp_imei_config (user_id uuid primary key, encrypted_key text not null, updated_at timestamptz not null default now());
create table public.sp_imei_orders (user_id uuid not null, imei text not null check (imei ~ '^[0-9]{15}$'), service int not null, day date not null, slot int not null check(slot between 1 and 30), status text not null check(status in ('submitted','complete','uncertain')), details jsonb, primary key(user_id,imei,service), unique(user_id,day,slot));
alter table public.sp_imei_config enable row level security;
alter table public.sp_imei_orders enable row level security;
revoke all on public.sp_imei_config, public.sp_imei_orders from public, anon, authenticated;
grant select,insert,update,delete on public.sp_imei_config to service_role;
grant select,insert,update on public.sp_imei_orders to service_role;
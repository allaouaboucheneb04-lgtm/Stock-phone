-- One operational cash account per enterprise, partnership (or personal), and currency.
-- Historical identifiers and ledger amounts remain unchanged.
alter table stock_v2.cash_accounts add column if not exists automatic_active boolean not null default true;
do $$
declare r record;
begin
 for r in
  select id from (select ca.*,row_number() over(partition by enterprise_id,partnership_id,currency order by (balance<>0) desc,(exists(select 1 from stock_v2.cash_entries ce where ce.wallet_id=ca.id)) desc,id) rn from stock_v2.cash_accounts ca where automatic_active and currency in ('CAD','DZD')) q where rn>1
 loop
  if exists(select 1 from stock_v2.cash_accounts where id=r.id and balance<>0)
   or exists(select 1 from stock_v2.cash_entries where wallet_id=r.id)
   or exists(select 1 from stock_v2.sales where wallet_id=r.id)
   or exists(select 1 from stock_v2.reservation_deposits where wallet_id=r.id)
   or exists(select 1 from stock_v2.deferred_withdrawals where wallet_id=r.id)
   or exists(select 1 from stock_v2.partnership_transfers where source_wallet=r.id or target_wallet=r.id)
   or exists(select 1 from stock_v2.general_expenses where wallet_id=r.id)
   or exists(select 1 from stock_v2.approval_requests where payload::text like '%'||r.id::text||'%')
  then raise exception 'Duplicate wallet has financial history; manual reconciliation required'; end if;
  update stock_v2.cash_accounts set automatic_active=false where id=r.id;
 end loop;
end $$;
create unique index if not exists cash_accounts_automatic_scope131 on stock_v2.cash_accounts(enterprise_id,partnership_id,currency) nulls not distinct where automatic_active and currency in ('CAD','DZD');

create or replace function stock_v2.ensure_wallets131(e uuid,p uuid) returns void language sql set search_path=pg_catalog as $$
 insert into stock_v2.cash_accounts(enterprise_id,partnership_id,name,currency)
 select e,p,'Caisse '||c,c from (values ('CAD'),('DZD')) v(c)
 on conflict (enterprise_id,partnership_id,currency) where automatic_active and currency in ('CAD','DZD') do nothing
$$;
revoke all on function stock_v2.ensure_wallets131(uuid,uuid) from public,anon,authenticated;

create or replace function stock_v2.wallet_scope131() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if tg_table_name='enterprises' then perform stock_v2.ensure_wallets131(new.id,null);
 elsif tg_table_name='partnership_parties' then
  if exists(select 1 from stock_v2.partnerships where id=new.partnership_id and status='active') then
   perform stock_v2.ensure_wallets131(new.enterprise_id,new.partnership_id);
  end if;
 elsif new.status='active' then
  perform stock_v2.ensure_wallets131(pp.enterprise_id,new.id) from stock_v2.partnership_parties pp where pp.partnership_id=new.id;
 end if;
 return new;
end $$;
revoke all on function stock_v2.wallet_scope131() from public,anon,authenticated;
create trigger cash_personal131 after insert on stock_v2.enterprises for each row execute function stock_v2.wallet_scope131();
create trigger cash_party131 after insert on stock_v2.partnership_parties for each row execute function stock_v2.wallet_scope131();
create trigger cash_partnership131 after insert or update of status on stock_v2.partnerships for each row execute function stock_v2.wallet_scope131();
select stock_v2.ensure_wallets131(id,null) from stock_v2.enterprises;
select stock_v2.ensure_wallets131(pp.enterprise_id,pp.partnership_id) from stock_v2.partnership_parties pp join stock_v2.partnerships p on p.id=pp.partnership_id where p.status='active';

-- Preserve the existing permission, audit, and idempotency logic; only change wallet provisioning and availability.
do $patch$
declare src text; old text; new text; target regprocedure;
begin
 target:='stock_v2.api_core_016(text,jsonb,uuid)'::regprocedure;
 src:=pg_get_functiondef(target);
 old:='INSERT INTO stock_v2.cash_accounts(partnership_id,enterprise_id,name,currency) VALUES(p,e,d->>''name'',upper(d->>''currency'')) RETURNING stock_v2.cash_accounts.id INTO id;';
 new:='IF upper(d->>''currency'') NOT IN (''CAD'',''DZD'') OR d->>''currency'' IS NULL THEN RAISE EXCEPTION ''CAD or DZD required''; END IF; PERFORM stock_v2.ensure_wallets131(e,p); SELECT ca.id INTO STRICT id FROM stock_v2.cash_accounts ca WHERE ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p AND ca.currency=upper(d->>''currency'') AND ca.automatic_active;';
 if strpos(src,old)=0 then raise exception 'wallet.create source changed'; end if; src:=replace(src,old,new);
 old:='WHERE (p IS NOT NULL AND ca.partnership_id=p OR p IS NULL AND ca.partnership_id IS NULL AND ca.enterprise_id=e) AND (cursor_id';
 if strpos(src,old)=0 then raise exception 'wallets source changed'; end if; src:=replace(src,old,'WHERE ca.automatic_active AND (p IS NOT NULL AND ca.partnership_id=p OR p IS NULL AND ca.partnership_id IS NULL AND ca.enterprise_id=e) AND (cursor_id');
 old:='WHERE ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p ORDER BY ca.id LIMIT 50';
 if strpos(src,old)=0 then raise exception 'sale_wallets source changed'; end if; src:=replace(src,old,'WHERE ca.automatic_active AND ca.enterprise_id=e AND ca.partnership_id IS NOT DISTINCT FROM p ORDER BY ca.id LIMIT 50');
 -- Both countries use their local currency; existing payment/refund links are not changed.
 old:='IF EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.country=''DZ'') AND wallet.currency<>''DZD'' THEN RAISE EXCEPTION ''Algerian sale must be DZD cash''; END IF;';
 if strpos(src,old)=0 then raise exception 'sale source changed'; end if; src:=replace(src,old,'IF EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND wallet.currency IS DISTINCT FROM CASE st.country WHEN ''DZ'' THEN ''DZD'' WHEN ''CA'' THEN ''CAD'' ELSE wallet.currency END) THEN RAISE EXCEPTION ''Store currency required''; END IF;');
 old:='IF EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND st.country=''DZ'') AND wallet.currency<>''DZD'' THEN RAISE EXCEPTION ''DZD cash required''; END IF;';
 if strpos(src,old)=0 then raise exception 'deposit source changed'; end if; src:=replace(src,old,'IF EXISTS(SELECT 1 FROM stock_v2.stores st WHERE st.id=s AND wallet.currency IS DISTINCT FROM CASE st.country WHEN ''DZ'' THEN ''DZD'' WHEN ''CA'' THEN ''CAD'' ELSE wallet.currency END) THEN RAISE EXCEPTION ''Store currency required''; END IF;');
 execute src;

 target:='stock_v2.post_cash(uuid,uuid,uuid,bigint,text,uuid)'::regprocedure; src:=pg_get_functiondef(target);
 old:='WHERE id=w FOR UPDATE'; if strpos(src,old)=0 then raise exception 'post_cash source changed';end if;
 execute replace(src,old,'WHERE id=w AND automatic_active FOR UPDATE');

 target:='stock_v2.workspace_checkout(text,jsonb,uuid)'::regprocedure; src:=pg_get_functiondef(target);
 old:='AND ca.currency=cur'; if strpos(src,old)=0 then raise exception 'checkout source changed';end if;
 execute replace(src,old,'AND ca.currency=cur AND ca.automatic_active');

 target:='stock_v2.finance_overview(jsonb,uuid)'::regprocedure;src:=pg_get_functiondef(target);
 old:='FROM stock_v2.cash_accounts ca WHERE ca.partnership_id=p),''[]'')';if strpos(src,old)=0 then raise exception 'finance source changed';end if;
 execute replace(src,old,'FROM stock_v2.cash_accounts ca WHERE ca.partnership_id=p AND ca.automatic_active),''[]'')');

 target:='stock_v2.workspace_read(jsonb)'::regprocedure;src:=pg_get_functiondef(target);
 old:='WHERE (w.partnership_id IS NULL AND w.enterprise_id IN (SELECT id FROM owned) OR w.partnership_id IN (SELECT id FROM shared))';
 if strpos(src,old)=0 then raise exception 'workspace source changed';end if;
 execute replace(src,old,'WHERE w.automatic_active AND (w.partnership_id IS NULL AND w.enterprise_id IN (SELECT id FROM owned) OR w.partnership_id IN (SELECT id FROM shared))');
end $patch$;

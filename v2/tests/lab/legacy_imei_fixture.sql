-- Executed by disposable lab ONLY, just before migration 020.
-- Simulate one existing device where a secondary IMEI was metadata.
BEGIN;
UPDATE stock_v2.platform_access_policy SET registration_mode='public';
SET LOCAL ROLE authenticated;
DO $$
DECLARE e uuid;s uuid;cmd uuid:=gen_random_uuid();
BEGIN
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"imei-test-legacy","email":"legacy@example.invalid","email_verified":true,"iss":"https://securetoken.google.com/stock-phone-8179e","aud":"stock-phone-8179e"}',true);
 e:=(public.stock_phone_v2('enterprise.create','{"name":"Legacy IMEI fixture"}',cmd)->>'id')::uuid;
 s:=(public.stock_phone_v2('store.create',jsonb_build_object('enterprise_id',e,'name','Legacy shop','country','DZ'),gen_random_uuid())->>'id')::uuid;
 PERFORM public.stock_phone_v2('inventory.add',jsonb_build_object('enterprise_id',e,'store_id',s,'name','Legacy fixture','category','Phone','tracking','serial','imei','390000000000001','attributes',jsonb_build_object('imei2','390000000000002','color','green'),'quantity',1,'purchase_currency','DZD','purchase_cost_minor','0'),gen_random_uuid());
END $$;
RESET ROLE;
UPDATE stock_v2.platform_access_policy SET registration_mode='private';
COMMIT;

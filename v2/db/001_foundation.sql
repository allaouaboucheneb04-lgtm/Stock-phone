-- V2 foundation. Apply only to a disposable development database.
BEGIN;
CREATE SCHEMA stock_v2;
REVOKE ALL ON SCHEMA stock_v2 FROM PUBLIC;
SET LOCAL search_path TO stock_v2, pg_catalog;
CREATE TABLE accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 firebase_uid text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE enterprises (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stores (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 enterprise_id uuid NOT NULL REFERENCES enterprises(id),
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
 country char(2) NOT NULL CHECK(country ~ '^[A-Z]{2}$'),
 UNIQUE(enterprise_id,id)
);
CREATE TABLE memberships (
 enterprise_id uuid NOT NULL REFERENCES enterprises(id),
 account_id uuid NOT NULL REFERENCES accounts(id),
 role text NOT NULL CHECK(role IN ('owner','employee')),
 revoked_at timestamptz,
 PRIMARY KEY(enterprise_id,account_id)
);
CREATE TABLE store_permissions (
 enterprise_id uuid NOT NULL,
 store_id uuid NOT NULL,
 account_id uuid NOT NULL,
 permission text NOT NULL CHECK(length(permission) BETWEEN 1 AND 100),
 PRIMARY KEY(store_id,account_id,permission),
 FOREIGN KEY(enterprise_id,store_id) REFERENCES stores(enterprise_id,id),
 FOREIGN KEY(enterprise_id,account_id) REFERENCES memberships(enterprise_id,account_id)
);
CREATE TABLE partnerships (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','closing','closed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE partnership_parties (
 partnership_id uuid NOT NULL REFERENCES partnerships(id),
 enterprise_id uuid NOT NULL REFERENCES enterprises(id),
 PRIMARY KEY(partnership_id,enterprise_id)
);
CREATE TABLE contracts (
 partnership_id uuid NOT NULL REFERENCES partnerships(id),
 version integer NOT NULL CHECK(version>0),
 terms jsonb NOT NULL CHECK(jsonb_typeof(terms)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(partnership_id,version)
);
CREATE TABLE contract_shares (
 partnership_id uuid NOT NULL,
 version integer NOT NULL,
 enterprise_id uuid NOT NULL,
 profit_bps integer NOT NULL CHECK(profit_bps BETWEEN 0 AND 10000),
 loss_bps integer NOT NULL CHECK(loss_bps BETWEEN 0 AND 10000),
 PRIMARY KEY(partnership_id,version,enterprise_id),
 FOREIGN KEY(partnership_id,version) REFERENCES contracts(partnership_id,version),
 FOREIGN KEY(partnership_id,enterprise_id) REFERENCES partnership_parties(partnership_id,enterprise_id)
);
CREATE TABLE contract_approvals (
 partnership_id uuid NOT NULL,
 version integer NOT NULL,
 enterprise_id uuid NOT NULL,
 account_id uuid NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(partnership_id,version,enterprise_id),
 FOREIGN KEY(partnership_id,version,enterprise_id) REFERENCES contract_shares(partnership_id,version,enterprise_id),
 FOREIGN KEY(enterprise_id,account_id) REFERENCES memberships(enterprise_id,account_id)
);
CREATE INDEX memberships_account_idx ON memberships(account_id) WHERE revoked_at IS NULL;
CREATE INDEX partnership_parties_enterprise_idx ON partnership_parties(enterprise_id);
-- Fail closed until verified server identity and authorization policies exist.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['accounts','enterprises','stores','memberships','store_permissions','partnerships','partnership_parties','contracts','contract_shares','contract_approvals'] LOOP
 EXECUTE format('ALTER TABLE stock_v2.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE stock_v2.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON stock_v2.%I FROM PUBLIC',t);
 END LOOP;
END $$;
COMMIT;
-- Activation, immutable contract versions, owner-only approvals, exact share totals,
-- verified Firebase identity, and runtime role grants must be implemented before use.

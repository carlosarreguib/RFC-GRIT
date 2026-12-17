-- New role `cotizador`: can only build and confirm offers with the quotation tool and manage their own
-- account. A new enum value cannot be used in the transaction that adds it, so the policies and the
-- function that use it are in the next migration.
alter type public.user_role add value if not exists 'cotizador';

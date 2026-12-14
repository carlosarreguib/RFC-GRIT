-- Phase 3 – reference data (DOMAIN_RULES §1). Idempotent: safe to run on any environment.
-- Products, companies, purchases and sales come from the one-off Excel migration (Phase 5).

insert into public.statuses (name, basis, probability) values
  ('Request',        'Pipeline',  0.10),
  ('Quotation',      'Pipeline',  0.30),
  ('Agreement',      'Pipeline',  0.70),
  ('Forecast',       'Forecast',  1.00),
  ('Purchase Order', 'Confirmed', 1.00),
  ('Delivered',      'Confirmed', 1.00),
  ('Lost',           'Lost',      0.00)
on conflict (name) do nothing;

insert into public.markets (name, channel) values
  ('ES/PT',  'Integration'),
  ('EU',     'Distribution'),
  ('Non-EU', 'Distribution')
on conflict (name) do nothing;

insert into public.incoterms (code) values
  ('DAP'), ('DDP'), ('FCA'), ('CPT'), ('CIF'), ('EXW'), ('FOB')
on conflict (code) do nothing;

insert into public.reps (code) values ('FM'), ('JT'), ('MM'), ('CA')
on conflict (code) do nothing;

insert into public.settings (id, opening_date, current_month_override, pipeline_threshold)
values (1, date '2027-01-01', null, 0.60)
on conflict (id) do nothing;

insert into public.quotas (year, quota_tco2eq)
select y, null from generate_series(2023, 2040) as y
on conflict (year) do nothing;

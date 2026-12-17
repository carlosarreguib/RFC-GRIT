-- Quotation tool follow-up (DOMAIN_RULES §12).
--  1. Packaging formats really used in offers: horizontal and vertical bottle, ISO tank, half ISO
--     tank and the small cylinders (61, 27 and 12 L). Codes that already existed (ISO, CYL12) are kept
--     and relabelled; the two that no offer uses (DRUM, BOTTLE) are removed. quote_lines.format_code
--     is `on delete set null`, so nothing that references them breaks.
--  2. Safety classification of each gas or blend (ISO 817 / ASHRAE 34: A1, A2L, A2, A3), printed in
--     the customer offer. Only the products whose class is certain are preloaded; the rest stay empty
--     and are filled in from Products.

insert into packaging_formats (code, label_es, label_en, sort, active) values
  ('BOTTLE_H', 'Botellón horizontal', 'Horizontal bottle', 1, true),
  ('BOTTLE_V', 'Botellón vertical',   'Vertical bottle',   2, true),
  ('ISO',      'ISO tank',            'ISO tank',          3, true),
  ('ISO_HALF', 'Half ISO tank',       'Half ISO tank',     4, true),
  ('CYL61',    'Cilindro 61 L',       '61 L cylinder',     5, true),
  ('CYL27',    'Cilindro 27 L',       '27 L cylinder',     6, true),
  ('CYL12',    'Cilindro 12 L',       '12 L cylinder',     7, true)
on conflict (code) do update
  set label_es = excluded.label_es,
      label_en = excluded.label_en,
      sort     = excluded.sort,
      active   = true;

delete from packaging_formats where code in ('DRUM', 'BOTTLE');

alter table products
  add column safety_class text check (safety_class in ('A1', 'A2L', 'A2', 'A3'));

comment on column products.safety_class is
  'ISO 817 / ASHRAE 34 safety class of the gas or blend (toxicity A + flammability 1, 2L, 2, 3); printed in the customer offer';

update products p
   set safety_class = v.sc
  from (values
    ('R-134a', 'A1'),  ('R-410A', 'A1'),  ('R-125', 'A1'),   ('R-32', 'A2L'),   ('R-227ea', 'A1'),
    ('R-1234ze', 'A2L'), ('R-1234ze (A)', 'A2L'), ('R-1234yf', 'A2L'),
    ('R-448A', 'A1'),  ('R-449A', 'A1'),  ('R-513A', 'A1'),  ('R-454B', 'A2L'), ('R-454C', 'A2L'),
    ('R-455A', 'A2L'), ('R-143a', 'A2L'), ('R-152a', 'A2'),  ('R-1233zd', 'A1'), ('R-23', 'A1'),
    ('R-290', 'A3'),   ('R-1150', 'A3'),  ('R-404A', 'A1'),  ('R-407A', 'A1'),  ('R-407C', 'A1'),
    ('R-407F', 'A1'),  ('R-407H', 'A1'),  ('R-417A', 'A1'),  ('R-417B', 'A1'),  ('R-422A', 'A1'),
    ('R-422D', 'A1'),  ('R-424A', 'A1'),  ('R-426A', 'A1'),  ('R-427A', 'A1'),  ('R-428A', 'A1'),
    ('R-434A', 'A1'),  ('R-438A', 'A1'),  ('R-442A', 'A1'),  ('R-444A', 'A2L'), ('R-450A', 'A1'),
    ('R-452A', 'A1'),  ('R-452B', 'A2L'), ('R-453A', 'A1'),  ('R-454A', 'A2L'), ('R-456A', 'A1'),
    ('R-507A', 'A1'),  ('R-515B', 'A1'),  ('R-600', 'A3'),   ('R-600a', 'A3'),  ('R-601', 'A3'),
    ('R-601a', 'A3'),  ('R-1270', 'A3'),  ('CO2', 'A1'),     ('R-1336mzz', 'A1')
  ) as v(name, sc)
 where p.name = v.name;

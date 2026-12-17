-- Packaging formats of the offer, ordered from smallest to largest, with the labels of the
-- business (12L, 27L, 61L, horizontal and vertical drum, half ISO tank, ISO tank).
update packaging_formats f
   set label_es = v.label_es,
       label_en = v.label_en,
       sort     = v.sort
  from (values
    ('CYL12',    '12L',                 '12L',             1),
    ('CYL27',    '27L',                 '27L',             2),
    ('CYL61',    '61L',                 '61L',             3),
    ('BOTTLE_H', 'Botellón horizontal', 'Horizontal Drum', 4),
    ('BOTTLE_V', 'Botellón vertical',   'Vertical Drum',   5),
    ('ISO_HALF', 'Medio ISO Tank',      'Half ISO Tank',   6),
    ('ISO',      'ISO Tank',            'ISO Tank',        7)
  ) as v(code, label_es, label_en, sort)
 where f.code = v.code;

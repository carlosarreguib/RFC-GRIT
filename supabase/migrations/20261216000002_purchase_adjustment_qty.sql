-- A purchase Adjustment is a stock correction: its kg may be negative (or 0 when it only fixes the
-- WAC through its price). Purchase and Opening lines keep qty >= 0.
alter table public.purchases drop constraint if exists purchases_qty_check;
alter table public.purchases
  add constraint purchases_qty_check check (qty >= 0 or type = 'Adjustment');

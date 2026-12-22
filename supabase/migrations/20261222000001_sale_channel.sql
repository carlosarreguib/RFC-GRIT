-- Channel per sale (decision 2026-12-22): a Spanish customer can buy both as Distribution and as
-- Integration, so the channel is no longer fixed by the market.
--  - sales.channel: the line's channel; null = fall back to the market's channel (markets.channel).
--  - companies.default_channel: proposed on a sale line when the customer is chosen; editable.
alter table public.sales add column channel public.channel_kind;
alter table public.companies add column default_channel public.channel_kind;

-- keep today's figures: every existing sale gets its market's channel
update public.sales s
   set channel = m.channel
  from public.markets m
 where m.name = s.market
   and s.channel is null;

-- and every company the channel of its market
update public.companies c
   set default_channel = m.channel
  from public.markets m
 where m.name = c.market
   and c.default_channel is null;

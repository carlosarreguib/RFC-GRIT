-- Companies: country (free text). The channel of a company is not stored: it follows its market
-- (markets.channel), so ES/PT = Integration and EU / Non-EU = Distribution.
alter table public.companies add column if not exists country text;

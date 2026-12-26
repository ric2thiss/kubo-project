create schema if not exists kubo;
revoke all on schema kubo from public;
create table if not exists kubo.rooms (
 code text primary key,
 data jsonb not null,
 expires timestamptz not null
);
revoke all on kubo.rooms from public;
alter table kubo.rooms enable row level security;
create index if not exists kubo_expiry on kubo.rooms(expires);

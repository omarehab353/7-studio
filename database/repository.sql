-- Run as a private application role in an empty database. The relational sketch is not required.
begin;
create schema if not exists studio;
revoke all on schema studio from public;
create table if not exists studio.repository (
 id integer primary key check(id=1), payload jsonb not null
);
revoke all on studio.repository from public;
alter table studio.repository enable row level security;
insert into studio.repository values (1,'{"users":[],"shops":[],"branches":[],"services":[],"barbers":[],"bookings":[],"sessions":[]}')
on conflict do nothing;
commit;

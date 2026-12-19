-- Design draft for Supabase PostgreSQL. Not applied by the local prototype.
-- This private schema is for a future authenticated Express service only.
create schema if not exists studio;
revoke all on schema studio from public, anon, authenticated;
create extension if not exists btree_gist;
create table studio.profiles (
 id uuid primary key references auth.users(id),
 role text not null check(role in ('business_owner','customer')),
 full_name text not null, phone text
);
create table studio.shops (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references studio.profiles,
 name text not null, slug text not null unique check(slug=lower(slug) and slug<>'' and slug !~ '[/?#[:space:]]'),
 cover_url text, logo_url text, active boolean not null default true
);
create table studio.branches (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references studio.shops,
 name text not null, address text, maps_url text,
 latitude double precision check(latitude between -90 and 90),
 longitude double precision check(longitude between -180 and 180),
 check((latitude is null)=(longitude is null)),
 active boolean not null default true, unique(shop_id,id)
);
create table studio.services (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references studio.shops,
 name text not null, price_egp numeric(12,2) check(price_egp>=0),
 duration_minutes integer not null check(duration_minutes>0), unique(shop_id,id)
);
create table studio.barbers (
 id uuid primary key default gen_random_uuid(), branch_id uuid not null references studio.branches,
 display_name text not null, unique(branch_id,id)
);
create table studio.assignments (
 shop_id uuid not null, branch_id uuid not null, barber_id uuid not null, service_id uuid not null,
 foreign key(shop_id,branch_id) references studio.branches(shop_id,id),
 foreign key(branch_id,barber_id) references studio.barbers(branch_id,id),
 foreign key(shop_id,service_id) references studio.services(shop_id,id),
 primary key(branch_id,barber_id,service_id)
);
-- Drafts are not reservations. Bind them to an opaque server session, then the authenticated customer.
create table studio.pending_bookings (
 id uuid primary key default gen_random_uuid(), session_id uuid not null,
 customer_id uuid references studio.profiles, branch_id uuid not null, barber_id uuid not null,
 service_id uuid not null, starts_at timestamptz not null, expires_at timestamptz not null,
 foreign key(branch_id,barber_id,service_id) references studio.assignments
);
create table studio.bookings (
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references studio.profiles,
 branch_id uuid not null, barber_id uuid not null, service_id uuid not null,
 foreign key(branch_id,barber_id,service_id) references studio.assignments,
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 price_egp numeric(12,2) check(price_egp>=0),
 status text not null check(status in ('confirmed','completed','cancelled','no_show')),
 exclude using gist (barber_id with =, tstzrange(starts_at,ends_at,'[)') with &&) where (status <> 'cancelled')
);
-- Future confirmation transaction: verify role, ownership of draft, active assignments,
-- schedule and time, derive price and duration from services, insert and delete draft atomically.
-- Return HTTP 409 on an overlap. Only return allowlisted public fields from shop routes.

-- ==============================================================================
-- SCHEMA SQL PARA GRUPO TAXIS UNIDOS (SUPABASE)
-- Copia y pega todo este script en el "SQL Editor" de tu panel de Supabase y pulsa "Run"
-- ==============================================================================

-- 1. Tabla de Unidades de Taxi (Unidades 1 a 6)
create table if not exists public.units (
  unit_number integer primary key check (unit_number between 1 and 6),
  driver_name text default '',
  driver_phone text default '',
  plate text default '',
  status text not null default 'offline' check (status in ('offline', 'available', 'busy')),
  lat double precision,
  lng double precision,
  heading double precision,
  accuracy double precision,
  active_ride_id text,
  updated_at timestamptz not null default now()
);

-- 2. Tabla de Viajes (Solicitudes y estados de viaje)
create table if not exists public.rides (
  id text primary key,
  passenger_id text not null,
  passenger_name text not null,
  passenger_phone text not null,
  origin_address text not null,
  origin_lat double precision not null,
  origin_lng double precision not null,
  destination_address text not null,
  destination_lat double precision not null,
  destination_lng double precision not null,
  distance_km numeric not null default 0,
  duration_min numeric not null default 0,
  estimated_fare numeric not null default 45,
  status text not null default 'searching' check (status in ('searching', 'en_route', 'arrived', 'in_progress', 'completed', 'cancelled')),
  assigned_unit_number integer references public.units(unit_number) on delete set null,
  driver_name text,
  driver_phone text,
  rejected_by_units jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  arrived_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz
);

-- 3. Índices para consultas en tiempo real rápidas
create index if not exists idx_rides_status on public.rides(status);
create index if not exists idx_rides_passenger on public.rides(passenger_id);
create index if not exists idx_rides_created on public.rides(created_at desc);

-- 4. Habilitar Seguridad a Nivel de Fila (RLS) y Políticas para el cliente anon
alter table public.units enable row level security;
alter table public.rides enable row level security;

-- Habilitar réplica completa para que Supabase Realtime envíe todos los campos al actualizar
alter table public.units replica identity full;
alter table public.rides replica identity full;


drop policy if exists "Acceso total para clientes de Taxis Unidos (units)" on public.units;
create policy "Acceso total para clientes de Taxis Unidos (units)"
  on public.units
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Acceso total para clientes de Taxis Unidos (rides)" on public.rides;
create policy "Acceso total para clientes de Taxis Unidos (rides)"
  on public.rides
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 5. Activar Tiempo Real (Supabase Realtime) para que choferes y pasajeros reciban avisos instantáneos
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'units'
  ) then
    alter publication supabase_realtime add table public.units;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rides'
  ) then
    alter publication supabase_realtime add table public.rides;
  end if;
end $$;

-- 6. Semilla inicial de las 6 unidades oficiales de Taxis Unidos
insert into public.units (unit_number, plate, status) values
  (1, 'TU-101', 'offline'),
  (2, 'TU-202', 'offline'),
  (3, 'TU-303', 'offline'),
  (4, 'TU-404', 'offline'),
  (5, 'TU-505', 'offline'),
  (6, 'TU-606', 'offline')
on conflict (unit_number) do nothing;

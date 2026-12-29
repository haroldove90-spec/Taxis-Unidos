-- ==============================================================================
-- SCHEMA SQL ACTUALIZADO PARA GRUPO TAXIS UNIDOS (SUPABASE)
-- Copia y pega este script en el "SQL Editor" de tu panel de Supabase y pulsa "Run"
-- ==============================================================================

-- 1. Tabla de Unidades de Taxi (Unidades 1 a 6 + Unidad 7 Especial Haroldo90)
create table if not exists public.units (
  unit_number integer primary key,
  driver_name text default '',
  driver_phone text default '',
  plate text default '',
  status text not null default 'offline' check (status in ('offline', 'available', 'busy')),
  lat double precision,
  lng double precision,
  heading double precision,
  accuracy double precision,
  active_ride_id text,
  avatar_url text default '',
  taxi_photo_url text default '',
  plate_photo_url text default '',
  updated_at timestamptz not null default now()
);

-- Asegurar restricción de unidad 1 a 50 (para permitir nuevas unidades registradas)
alter table public.units drop constraint if exists units_unit_number_check;
alter table public.units add constraint units_unit_number_check check (unit_number between 1 and 50);

-- Si la tabla ya existía, añadir las columnas de fotos sin borrar datos
alter table public.units 
  add column if not exists avatar_url text default '',
  add column if not exists taxi_photo_url text default '',
  add column if not exists plate_photo_url text default '';

-- 2. Tabla de Credenciales y Cuentas de Choferes
create table if not exists public.driver_accounts (
  username text primary key,
  password text not null,
  unit_number integer not null references public.units(unit_number) on delete cascade,
  full_name text not null default '',
  whatsapp_phone text not null default '',
  plate text not null default '',
  avatar_url text default '',
  taxi_photo_url text default '',
  plate_photo_url text default '',
  ine_photo_url text default '',
  license_photo_url text default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Si la tabla ya existía, añadir las columnas de fotos, documentos y estado sin borrar datos
alter table public.driver_accounts 
  add column if not exists avatar_url text default '',
  add column if not exists taxi_photo_url text default '',
  add column if not exists plate_photo_url text default '',
  add column if not exists ine_photo_url text default '',
  add column if not exists license_photo_url text default '',
  add column if not exists status text default 'pending';

-- 3. Tabla de Viajes (Solicitudes y estados de viaje)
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
  driver_avatar_url text default '',
  taxi_photo_url text default '',
  plate_photo_url text default '',
  rejected_by_units jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  arrived_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz
);

-- Si la tabla de viajes ya existía, añadir las columnas de fotos visibles para el pasajero
alter table public.rides 
  add column if not exists driver_avatar_url text default '',
  add column if not exists taxi_photo_url text default '',
  add column if not exists plate_photo_url text default '';

-- 4. Tabla de Configuración de Tarifas y WhatsApp Central (Ajustes Admin)
create table if not exists public.app_settings (
  id text primary key default 'default',
  base_fare numeric not null default 35,
  per_km numeric not null default 12,
  per_min numeric not null default 2.5,
  min_fare numeric not null default 45,
  currency text not null default 'MXN',
  night_fare_enabled boolean not null default true,
  night_start_hour integer not null default 22,
  night_end_hour integer not null default 6,
  night_multiplier numeric not null default 1.2,
  peak_multiplier numeric not null default 1.0,
  dispatch_whatsapp text not null default '5216567926915',
  updated_at timestamptz not null default now()
);

-- 5. Índices para consultas en tiempo real rápidas
create index if not exists idx_rides_status on public.rides(status);
create index if not exists idx_rides_passenger on public.rides(passenger_id);
create index if not exists idx_rides_created on public.rides(created_at desc);

-- 6. Habilitar Seguridad a Nivel de Fila (RLS) y Políticas
alter table public.units enable row level security;
alter table public.driver_accounts enable row level security;
alter table public.rides enable row level security;
alter table public.app_settings enable row level security;

-- Habilitar réplica completa para que Supabase Realtime envíe todos los campos al actualizar
alter table public.units replica identity full;
alter table public.driver_accounts replica identity full;
alter table public.rides replica identity full;
alter table public.app_settings replica identity full;

drop policy if exists "Acceso total para clientes de Taxis Unidos (units)" on public.units;
create policy "Acceso total para clientes de Taxis Unidos (units)"
  on public.units
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Acceso total para choferes de Taxis Unidos (driver_accounts)" on public.driver_accounts;
create policy "Acceso total para choferes de Taxis Unidos (driver_accounts)"
  on public.driver_accounts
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

drop policy if exists "Acceso total para configuracion (app_settings)" on public.app_settings;
create policy "Acceso total para configuracion (app_settings)"
  on public.app_settings
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 7. Activar Supabase Realtime para unidades, choferes, viajes y configuración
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
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'driver_accounts'
  ) then
    alter publication supabase_realtime add table public.driver_accounts;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rides'
  ) then
    alter publication supabase_realtime add table public.rides;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_settings'
  ) then
    alter publication supabase_realtime add table public.app_settings;
  end if;
end $$;

-- 8. Semilla inicial de las 7 unidades oficiales de Taxis Unidos
insert into public.units (unit_number, plate, status, driver_name) values
  (1, 'TU-101', 'offline', 'Chofer Unidad 1'),
  (2, 'TU-202', 'offline', 'Chofer Unidad 2'),
  (3, 'TU-303', 'offline', 'Chofer Unidad 3'),
  (4, 'TU-404', 'offline', 'Chofer Unidad 4'),
  (5, 'TU-505', 'offline', 'Chofer Unidad 5'),
  (6, 'TU-606', 'offline', 'Chofer Unidad 6'),
  (7, 'TU-707', 'offline', 'Haroldo Anguiano')
on conflict (unit_number) do nothing;

-- 9. Credenciales autorizadas para los choferes (Contraseña: Chevropar#1970)
insert into public.driver_accounts (username, password, unit_number, full_name, plate, status) values
  ('taxi-1', 'Chevropar#1970', 1, 'Chofer Unidad 1', 'TU-101', 'approved'),
  ('taxi-2', 'Chevropar#1970', 2, 'Chofer Unidad 2', 'TU-202', 'approved'),
  ('taxi-3', 'Chevropar#1970', 3, 'Chofer Unidad 3', 'TU-303', 'approved'),
  ('taxi-4', 'Chevropar#1970', 4, 'Chofer Unidad 4', 'TU-404', 'approved'),
  ('taxi-5', 'Chevropar#1970', 5, 'Chofer Unidad 5', 'TU-505', 'approved'),
  ('taxi-6', 'Chevropar#1970', 6, 'Chofer Unidad 6', 'TU-606', 'approved'),
  ('haroldo90', 'Chevropar#1970', 7, 'Haroldo Anguiano', 'TU-707', 'approved')
on conflict (username) do update set
  password = excluded.password,
  unit_number = excluded.unit_number,
  full_name = excluded.full_name,
  plate = excluded.plate,
  status = 'approved';

-- 10. Configuración inicial de tarifas y número de WhatsApp de despacho central
insert into public.app_settings (
  id,
  base_fare,
  per_km,
  per_min,
  min_fare,
  currency,
  night_fare_enabled,
  night_start_hour,
  night_end_hour,
  night_multiplier,
  peak_multiplier,
  dispatch_whatsapp
) values (
  'default',
  35,
  12,
  2.5,
  45,
  'MXN',
  true,
  22,
  6,
  1.2,
  1.0,
  '5216567926915'
)
on conflict (id) do update set
  dispatch_whatsapp = excluded.dispatch_whatsapp;

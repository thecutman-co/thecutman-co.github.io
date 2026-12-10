-- =====================================================================
-- The Cutman Co. — sistema de turnos
-- La base de datos es la que decide si un turno está libre:
-- una restricción EXCLUDE impide dos turnos confirmados del mismo
-- barbero que se superpongan, aunque lleguen al mismo tiempo.
-- =====================================================================

create extension if not exists btree_gist;

create table if not exists public.turnos (
  id                 uuid primary key default gen_random_uuid(),
  barbero            text not null,
  sucursal           text not null,
  servicio           text not null,
  -- timestamptz guarda el instante exacto; se muestra en America/Argentina/Buenos_Aires
  inicio             timestamptz not null,
  fin                timestamptz not null,
  nombre             text not null check (char_length(nombre) between 2 and 80),
  telefono           text not null check (telefono ~ '^[0-9]{8,15}$'),
  nota               text check (nota is null or char_length(nota) <= 300),
  estado             text not null default 'confirmado' check (estado in ('confirmado', 'cancelado')),
  token_cancelacion  text not null unique check (char_length(token_cancelacion) >= 40),
  codigo             text not null unique check (codigo ~ '^[A-Z2-9]{6}$'),
  google_event_id    text,
  consentimiento_at  timestamptz not null,
  created_at         timestamptz not null default now(),
  cancelado_at       timestamptz,
  constraint turnos_fin_despues_de_inicio check (fin > inicio),
  -- Imposible reservar dos veces el mismo horario del mismo barbero.
  -- Solo cuenta para turnos confirmados: al cancelar, el horario se libera.
  constraint turnos_sin_superposicion
    exclude using gist (barbero with =, tstzrange(inicio, fin, '[)') with &&)
    where (estado = 'confirmado')
);

comment on table public.turnos is 'Turnos reservados desde la página. Solo se accede desde las Edge Functions.';

create index if not exists turnos_confirmados_inicio on public.turnos (inicio) where estado = 'confirmado';
create index if not exists turnos_telefono_creado on public.turnos (telefono, created_at);

-- RLS activado y sin políticas: nadie con la clave pública puede leer ni escribir.
alter table public.turnos enable row level security;
revoke all on public.turnos from anon, authenticated;


-- ---------------------------------------------------------------------
-- Horarios ocupados (para disponibilidad). Solo horarios, sin datos personales.
-- ---------------------------------------------------------------------
create or replace function public.turnos_ocupados(p_desde timestamptz, p_hasta timestamptz, p_barberos text[])
returns table (barbero text, inicio timestamptz, fin timestamptz)
language sql stable
set search_path = public
as $$
  select t.barbero, t.inicio, t.fin
  from public.turnos t
  where t.estado = 'confirmado'
    and t.barbero = any (p_barberos)
    and t.inicio < p_hasta
    and t.fin > p_desde
  order by t.inicio;
$$;


-- ---------------------------------------------------------------------
-- Reservar. Errores que devuelve:
--   23P01 (exclusion_violation)  → el horario se acaba de ocupar
--   'limite_telefono'            → más de 3 reservas en el día con ese teléfono
-- ---------------------------------------------------------------------
create or replace function public.reservar_turno(
  p_barbero text, p_sucursal text, p_servicio text,
  p_inicio timestamptz, p_fin timestamptz,
  p_nombre text, p_telefono text, p_nota text,
  p_token text, p_limite_por_dia int default 3
)
returns table (id uuid, codigo text)
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
  v_codigo text;
  v_restriccion text;
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- sin 0/O ni 1/I para que no se confundan
  v_intento int := 0;
begin
  -- Un teléfono a la vez: evita que dos reservas simultáneas del mismo número salteen el límite.
  perform pg_advisory_xact_lock(hashtext('turnos-tel:' || p_telefono));

  if (select count(*) from public.turnos t
      where t.telefono = p_telefono
        and (t.created_at at time zone 'America/Argentina/Buenos_Aires')::date = v_hoy) >= p_limite_por_dia then
    raise exception 'limite_telefono' using errcode = 'P0001';
  end if;

  loop
    v_intento := v_intento + 1;
    v_codigo := '';
    for i in 1..6 loop
      v_codigo := v_codigo || substr(v_alfabeto, 1 + floor(random() * length(v_alfabeto))::int, 1);
    end loop;
    begin
      insert into public.turnos (barbero, sucursal, servicio, inicio, fin, nombre, telefono, nota,
                                 token_cancelacion, codigo, consentimiento_at)
      values (p_barbero, p_sucursal, p_servicio, p_inicio, p_fin, p_nombre, p_telefono, nullif(p_nota, ''),
              p_token, v_codigo, now())
      returning turnos.id into v_id;
      exit;
    exception when unique_violation then
      get stacked diagnostics v_restriccion = constraint_name;
      -- Si se repitió el código corto (muy raro), se genera otro. Cualquier otra cosa sube.
      if v_restriccion <> 'turnos_codigo_key' or v_intento >= 5 then
        raise;
      end if;
    end;
  end loop;

  return query select v_id, v_codigo;
end;
$$;


-- ---------------------------------------------------------------------
-- Guardar el id del evento de Google Calendar
-- ---------------------------------------------------------------------
create or replace function public.turno_guardar_evento(p_id uuid, p_event_id text)
returns void
language sql
set search_path = public
as $$
  update public.turnos set google_event_id = p_event_id where id = p_id;
$$;


-- ---------------------------------------------------------------------
-- Ver un turno por su token (para la página de cancelación)
-- ---------------------------------------------------------------------
create or replace function public.turno_por_token(p_token text)
returns table (codigo text, barbero text, sucursal text, servicio text, inicio timestamptz, fin timestamptz,
               nombre text, estado text)
language sql stable
set search_path = public
as $$
  select t.codigo, t.barbero, t.sucursal, t.servicio, t.inicio, t.fin, t.nombre, t.estado
  from public.turnos t
  where t.token_cancelacion = p_token;
$$;


-- ---------------------------------------------------------------------
-- Cancelar. resultado: 'cancelado' | 'ya_cancelado' | 'fuera_de_plazo' | 'no_encontrado'
-- El plazo se controla acá, con la hora del servidor.
-- ---------------------------------------------------------------------
create or replace function public.cancelar_turno(p_token text, p_plazo_min int)
returns table (resultado text, codigo text, barbero text, sucursal text, servicio text,
               inicio timestamptz, google_event_id text)
language plpgsql
set search_path = public
as $$
declare
  v public.turnos%rowtype;
begin
  select * into v from public.turnos t where t.token_cancelacion = p_token for update;
  if not found then
    return query select 'no_encontrado'::text, null::text, null::text, null::text, null::text, null::timestamptz, null::text;
    return;
  end if;
  if v.estado = 'cancelado' then
    return query select 'ya_cancelado'::text, v.codigo, v.barbero, v.sucursal, v.servicio, v.inicio, v.google_event_id;
    return;
  end if;
  if v.inicio - make_interval(mins => p_plazo_min) <= now() then
    return query select 'fuera_de_plazo'::text, v.codigo, v.barbero, v.sucursal, v.servicio, v.inicio, v.google_event_id;
    return;
  end if;
  update public.turnos set estado = 'cancelado', cancelado_at = now() where turnos.id = v.id;
  return query select 'cancelado'::text, v.codigo, v.barbero, v.sucursal, v.servicio, v.inicio, v.google_event_id;
end;
$$;


-- Solo las Edge Functions (rol service_role) pueden usar estas funciones.
revoke execute on function public.turnos_ocupados(timestamptz, timestamptz, text[]) from public, anon, authenticated;
revoke execute on function public.reservar_turno(text, text, text, timestamptz, timestamptz, text, text, text, text, int) from public, anon, authenticated;
revoke execute on function public.turno_guardar_evento(uuid, text) from public, anon, authenticated;
revoke execute on function public.turno_por_token(text) from public, anon, authenticated;
revoke execute on function public.cancelar_turno(text, int) from public, anon, authenticated;
grant execute on function public.turnos_ocupados(timestamptz, timestamptz, text[]) to service_role;
grant execute on function public.reservar_turno(text, text, text, timestamptz, timestamptz, text, text, text, text, int) to service_role;
grant execute on function public.turno_guardar_evento(uuid, text) to service_role;
grant execute on function public.turno_por_token(text) to service_role;
grant execute on function public.cancelar_turno(text, int) to service_role;
grant select, insert, update on public.turnos to service_role;

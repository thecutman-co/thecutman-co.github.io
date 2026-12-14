-- =====================================================================
-- The Cutman Co. — agenda de la barbería (estilo agenda por barbero)
--   * turnos cargados desde el panel (por teléfono, en el local), con o sin WhatsApp
--   * sobreturnos: un turno extra encima de otro, que queda registrado
--   * bloqueos: la barbería "saca" horarios (un barbero o toda la sucursal)
-- Todo sigue siendo accesible solo desde las Edge Functions (service_role).
-- =====================================================================

alter table public.turnos add column if not exists sobreturno boolean not null default false;
alter table public.turnos add column if not exists origen text not null default 'web';
do $$ begin
  alter table public.turnos add constraint turnos_origen check (origen in ('web', 'panel'));
exception when duplicate_object then null; end $$;

-- Los turnos que carga la barbería pueden no tener WhatsApp ni consentimiento online.
alter table public.turnos alter column telefono drop not null;
alter table public.turnos alter column consentimiento_at drop not null;
do $$ begin
  alter table public.turnos add constraint turnos_web_con_datos
    check (origen = 'panel' or (telefono is not null and consentimiento_at is not null));
exception when duplicate_object then null; end $$;

-- Los sobreturnos no cuentan para "un turno por barbero a la vez" (los carga la barbería a propósito).
alter table public.turnos drop constraint if exists turnos_sin_superposicion;
alter table public.turnos add constraint turnos_sin_superposicion
  exclude using gist (barbero with =, tstzrange(inicio, fin, '[)') with &&)
  where (estado = 'confirmado' and not sobreturno);


-- ---------------------------------------------------------------------
-- Bloqueos: horarios que la barbería saca de la agenda.
-- barbero null = toda la sucursal.
-- ---------------------------------------------------------------------
create table if not exists public.bloqueos (
  id               uuid primary key default gen_random_uuid(),
  sucursal         text not null,
  barbero          text,
  inicio           timestamptz not null,
  fin              timestamptz not null,
  motivo           text check (motivo is null or char_length(motivo) <= 80),
  google_event_id  text,
  created_at       timestamptz not null default now(),
  constraint bloqueos_fin_despues_de_inicio check (fin > inicio)
);
create index if not exists bloqueos_inicio on public.bloqueos (inicio);
alter table public.bloqueos enable row level security;
revoke all on public.bloqueos from anon, authenticated;
grant select, insert, update, delete on public.bloqueos to service_role;


-- Reservar desde la página: igual que antes, pero respetando los bloqueos del panel.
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
  -- Un barbero a la vez: con muchas reservas simultáneas del mismo horario, la restricción EXCLUDE
  -- puede trabarse entre sí (deadlock). Haciendo fila por barbero, el primero entra y el resto recibe "ocupado".
  perform pg_advisory_xact_lock(hashtext('turnos-barbero:' || p_barbero));

  -- Horario bloqueado por la barbería desde el panel (solo ese barbero, o toda la sucursal).
  if exists (select 1 from public.bloqueos b
             where (b.barbero = p_barbero or (b.barbero is null and b.sucursal = p_sucursal))
               and b.inicio < p_fin and b.fin > p_inicio) then
    raise exception 'bloqueado' using errcode = 'P0001';
  end if;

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
-- Turno cargado por la barbería desde el panel.
-- Si se superpone con otro y no es sobreturno → 23P01 (el panel ofrece cargarlo como sobreturno).
-- ---------------------------------------------------------------------
create or replace function public.panel_crear_turno(
  p_barbero text, p_sucursal text, p_servicio text, p_inicio timestamptz, p_fin timestamptz,
  p_nombre text, p_telefono text, p_nota text, p_token text, p_sobreturno boolean
)
returns table (id uuid, codigo text)
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
  v_codigo text;
  v_restriccion text;
  v_alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_intento int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('turnos-barbero:' || p_barbero));
  loop
    v_intento := v_intento + 1;
    v_codigo := '';
    for i in 1..6 loop
      v_codigo := v_codigo || substr(v_alfabeto, 1 + floor(random() * length(v_alfabeto))::int, 1);
    end loop;
    begin
      insert into public.turnos (barbero, sucursal, servicio, inicio, fin, nombre, telefono, nota,
                                 token_cancelacion, codigo, origen, sobreturno)
      values (p_barbero, p_sucursal, p_servicio, p_inicio, p_fin, p_nombre, nullif(p_telefono, ''), nullif(p_nota, ''),
              p_token, v_codigo, 'panel', coalesce(p_sobreturno, false))
      returning turnos.id into v_id;
      exit;
    exception when unique_violation then
      get stacked diagnostics v_restriccion = constraint_name;
      if v_restriccion <> 'turnos_codigo_key' or v_intento >= 5 then
        raise;
      end if;
    end;
  end loop;
  return query select v_id, v_codigo;
end;
$$;


-- Con qué turno choca un horario (para avisar "ya está ocupado por Juan a las 15:00").
create or replace function public.panel_conflicto(p_barbero text, p_inicio timestamptz, p_fin timestamptz)
returns table (nombre text, inicio timestamptz)
language sql stable
set search_path = public
as $$
  select t.nombre, t.inicio from public.turnos t
  where t.barbero = p_barbero and t.estado = 'confirmado' and not t.sobreturno
    and t.inicio < p_fin and t.fin > p_inicio
  order by t.inicio limit 1;
$$;


-- Panel: turnos de un rango y cancelaciones recientes (ahora con sobreturno y origen).
drop function if exists public.panel_turnos(timestamptz, timestamptz);
drop function if exists public.panel_cancelaciones(timestamptz);

create function public.panel_turnos(p_desde timestamptz, p_hasta timestamptz)
returns table (id uuid, codigo text, barbero text, sucursal text, servicio text, inicio timestamptz, fin timestamptz,
               nombre text, telefono text, nota text, estado text, cancelado_por text, cancelado_at timestamptz,
               created_at timestamptz, sobreturno boolean, origen text)
language sql stable
set search_path = public
as $$
  select t.id, t.codigo, t.barbero, t.sucursal, t.servicio, t.inicio, t.fin, t.nombre, t.telefono, t.nota,
         t.estado, t.cancelado_por, t.cancelado_at, t.created_at, t.sobreturno, t.origen
  from public.turnos t
  where t.inicio < p_hasta and t.fin > p_desde
  order by t.inicio, t.barbero;
$$;

create function public.panel_cancelaciones(p_desde timestamptz)
returns table (id uuid, codigo text, barbero text, sucursal text, servicio text, inicio timestamptz, fin timestamptz,
               nombre text, telefono text, nota text, estado text, cancelado_por text, cancelado_at timestamptz,
               created_at timestamptz, sobreturno boolean, origen text)
language sql stable
set search_path = public
as $$
  select t.id, t.codigo, t.barbero, t.sucursal, t.servicio, t.inicio, t.fin, t.nombre, t.telefono, t.nota,
         t.estado, t.cancelado_por, t.cancelado_at, t.created_at, t.sobreturno, t.origen
  from public.turnos t
  where t.estado = 'cancelado' and t.cancelado_at >= p_desde
  order by t.cancelado_at desc
  limit 50;
$$;


-- ---------------------------------------------------------------------
-- Bloqueos: crear, quitar, listar.
-- ---------------------------------------------------------------------
create or replace function public.panel_bloquear(p_sucursal text, p_barbero text, p_inicio timestamptz, p_fin timestamptz, p_motivo text)
returns uuid
language plpgsql
set search_path = public
as $$
declare v_id uuid;
begin
  if p_barbero is not null then
    perform pg_advisory_xact_lock(hashtext('turnos-barbero:' || p_barbero));
  end if;
  insert into public.bloqueos (sucursal, barbero, inicio, fin, motivo)
  values (p_sucursal, nullif(p_barbero, ''), p_inicio, p_fin, nullif(p_motivo, ''))
  returning bloqueos.id into v_id;
  return v_id;
end;
$$;

create or replace function public.panel_bloqueo_evento(p_id uuid, p_event_id text)
returns void
language sql
set search_path = public
as $$
  update public.bloqueos set google_event_id = p_event_id where id = p_id;
$$;

-- Devuelve el id del evento de Google para borrarlo ('' si no tenía; null si el bloqueo no existe).
create or replace function public.panel_desbloquear(p_id uuid)
returns text
language sql
set search_path = public
as $$
  delete from public.bloqueos where id = p_id returning coalesce(google_event_id, '');
$$;

create or replace function public.bloqueos_en(p_desde timestamptz, p_hasta timestamptz)
returns table (id uuid, sucursal text, barbero text, inicio timestamptz, fin timestamptz, motivo text)
language sql stable
set search_path = public
as $$
  select b.id, b.sucursal, b.barbero, b.inicio, b.fin, b.motivo
  from public.bloqueos b
  where b.inicio < p_hasta and b.fin > p_desde
  order by b.inicio;
$$;


revoke execute on function public.panel_crear_turno(text, text, text, timestamptz, timestamptz, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.panel_conflicto(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.panel_turnos(timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.panel_cancelaciones(timestamptz) from public, anon, authenticated;
revoke execute on function public.panel_bloquear(text, text, timestamptz, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.panel_bloqueo_evento(uuid, text) from public, anon, authenticated;
revoke execute on function public.panel_desbloquear(uuid) from public, anon, authenticated;
revoke execute on function public.bloqueos_en(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.panel_crear_turno(text, text, text, timestamptz, timestamptz, text, text, text, text, boolean) to service_role;
grant execute on function public.panel_conflicto(text, timestamptz, timestamptz) to service_role;
grant execute on function public.panel_turnos(timestamptz, timestamptz) to service_role;
grant execute on function public.panel_cancelaciones(timestamptz) to service_role;
grant execute on function public.panel_bloquear(text, text, timestamptz, timestamptz, text) to service_role;
grant execute on function public.panel_bloqueo_evento(uuid, text) to service_role;
grant execute on function public.panel_desbloquear(uuid) to service_role;
grant execute on function public.bloqueos_en(timestamptz, timestamptz) to service_role;

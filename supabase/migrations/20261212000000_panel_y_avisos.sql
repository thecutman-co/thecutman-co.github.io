-- =====================================================================
-- The Cutman Co. — panel de la barbería y cancelaciones
--   * quién canceló cada turno (cliente, barbería o borrado en Google Calendar)
--   * buscar un turno con código + teléfono (si el cliente perdió el link)
--   * funciones del panel: ver turnos con datos de contacto y cancelar sin plazo
-- Todo sigue siendo accesible solo desde las Edge Functions (service_role).
-- =====================================================================

alter table public.turnos
  add column if not exists cancelado_por text
  check (cancelado_por is null or cancelado_por in ('cliente', 'barberia', 'calendario'));

create index if not exists turnos_cancelado_at on public.turnos (cancelado_at) where estado = 'cancelado';


-- Reservar: igual que antes, pero haciendo fila por barbero (ver comentario adentro).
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


-- El cliente cancela con su link (igual que antes, ahora queda registrado que fue el cliente).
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
  update public.turnos set estado = 'cancelado', cancelado_at = now(), cancelado_por = 'cliente' where turnos.id = v.id;
  return query select 'cancelado'::text, v.codigo, v.barbero, v.sucursal, v.servicio, v.inicio, v.google_event_id;
end;
$$;


-- Si el cliente perdió el link: código del turno + su número (alcanza con que coincidan los últimos 8 dígitos).
-- Devuelve el token solo si las dos cosas coinciden.
create or replace function public.turno_token_por_codigo(p_codigo text, p_telefono text)
returns text
language sql stable
set search_path = public
as $$
  select t.token_cancelacion
  from public.turnos t
  where t.codigo = upper(p_codigo)
    and length(regexp_replace(p_telefono, '\D', '', 'g')) >= 8
    and right(t.telefono, 8) = right(regexp_replace(p_telefono, '\D', '', 'g'), 8)
  limit 1;
$$;


-- Panel: turnos de un rango de días (con datos de contacto, solo para la barbería).
create or replace function public.panel_turnos(p_desde timestamptz, p_hasta timestamptz)
returns table (id uuid, codigo text, barbero text, sucursal text, servicio text, inicio timestamptz, fin timestamptz,
               nombre text, telefono text, nota text, estado text, cancelado_por text, cancelado_at timestamptz,
               created_at timestamptz)
language sql stable
set search_path = public
as $$
  select t.id, t.codigo, t.barbero, t.sucursal, t.servicio, t.inicio, t.fin, t.nombre, t.telefono, t.nota,
         t.estado, t.cancelado_por, t.cancelado_at, t.created_at
  from public.turnos t
  where t.inicio < p_hasta and t.fin > p_desde
  order by t.inicio, t.barbero;
$$;


-- Panel: cancelaciones hechas desde un momento (para el aviso de "cancelaciones recientes").
create or replace function public.panel_cancelaciones(p_desde timestamptz)
returns table (id uuid, codigo text, barbero text, sucursal text, servicio text, inicio timestamptz, fin timestamptz,
               nombre text, telefono text, nota text, estado text, cancelado_por text, cancelado_at timestamptz,
               created_at timestamptz)
language sql stable
set search_path = public
as $$
  select t.id, t.codigo, t.barbero, t.sucursal, t.servicio, t.inicio, t.fin, t.nombre, t.telefono, t.nota,
         t.estado, t.cancelado_por, t.cancelado_at, t.created_at
  from public.turnos t
  where t.estado = 'cancelado' and t.cancelado_at >= p_desde
  order by t.cancelado_at desc
  limit 50;
$$;


-- La barbería cancela (desde el panel o borrando el evento en Google Calendar). Sin plazo.
-- resultado: 'cancelado' | 'ya_cancelado' | 'no_encontrado'
create or replace function public.panel_cancelar(p_id uuid, p_por text)
returns table (resultado text, codigo text, barbero text, sucursal text, servicio text, inicio timestamptz,
               nombre text, telefono text, google_event_id text)
language plpgsql
set search_path = public
as $$
declare
  v public.turnos%rowtype;
begin
  if p_por not in ('barberia', 'calendario') then
    raise exception 'quien_cancela' using errcode = '22023';
  end if;
  select * into v from public.turnos t where t.id = p_id for update;
  if not found then
    return query select 'no_encontrado'::text, null::text, null::text, null::text, null::text, null::timestamptz, null::text, null::text, null::text;
    return;
  end if;
  if v.estado = 'cancelado' then
    return query select 'ya_cancelado'::text, v.codigo, v.barbero, v.sucursal, v.servicio, v.inicio, v.nombre, v.telefono, v.google_event_id;
    return;
  end if;
  update public.turnos set estado = 'cancelado', cancelado_at = now(), cancelado_por = p_por where turnos.id = v.id;
  return query select 'cancelado'::text, v.codigo, v.barbero, v.sucursal, v.servicio, v.inicio, v.nombre, v.telefono, v.google_event_id;
end;
$$;


-- Turnos confirmados que tienen evento en Google Calendar (para detectar los que la barbería borró del calendario).
create or replace function public.turnos_con_evento(p_desde timestamptz, p_hasta timestamptz)
returns table (id uuid, google_event_id text)
language sql stable
set search_path = public
as $$
  select t.id, t.google_event_id
  from public.turnos t
  where t.estado = 'confirmado' and t.google_event_id is not null
    and t.inicio < p_hasta and t.fin > p_desde;
$$;


revoke execute on function public.turno_token_por_codigo(text, text) from public, anon, authenticated;
revoke execute on function public.panel_turnos(timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.panel_cancelaciones(timestamptz) from public, anon, authenticated;
revoke execute on function public.panel_cancelar(uuid, text) from public, anon, authenticated;
revoke execute on function public.turnos_con_evento(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.turno_token_por_codigo(text, text) to service_role;
grant execute on function public.panel_turnos(timestamptz, timestamptz) to service_role;
grant execute on function public.panel_cancelaciones(timestamptz) to service_role;
grant execute on function public.panel_cancelar(uuid, text) to service_role;
grant execute on function public.turnos_con_evento(timestamptz, timestamptz) to service_role;

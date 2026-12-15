-- Estadísticas del panel ("Números") y un índice para que la agenda siga rápida con muchos turnos.
-- Se puede correr más de una vez sin problema.

-- panel_turnos busca por fecha también los cancelados: índice por inicio para todos los estados.
create index if not exists turnos_inicio on public.turnos (inicio);

-- Resumen para el panel. Fechas y meses en hora de Argentina.
-- p_hoy: el día de hoy en Argentina (lo manda la función, así las pruebas pueden fijarlo).
create or replace function public.panel_estadisticas(p_hoy date)
returns jsonb
language sql stable
set search_path = public
as $$
  with base as (
    select t.*, (t.inicio at time zone 'America/Argentina/Buenos_Aires')::date as dia
    from public.turnos t
    where t.inicio >= make_date(extract(year from p_hoy)::int - 1, 1, 1)::timestamp at time zone 'America/Argentina/Buenos_Aires'
      and t.inicio <  make_date(extract(year from p_hoy)::int + 1, 1, 1)::timestamp at time zone 'America/Argentina/Buenos_Aires'
  ),
  anio as (select * from base where extract(year from dia) = extract(year from p_hoy)),
  ok as (select * from anio where estado = 'confirmado')
  select jsonb_build_object(
    'anio', extract(year from p_hoy)::int,
    'turnosAnio', (select count(*) from ok),
    'turnosAnioPasado', (select count(*) from base where estado = 'confirmado' and extract(year from dia) = extract(year from p_hoy) - 1),
    'turnosAnioPasadoHastaHoy', (select count(*) from base where estado = 'confirmado' and extract(year from dia) = extract(year from p_hoy) - 1
                                   and dia <= (p_hoy - interval '1 year')::date),
    'atendidosHastaHoy', (select count(*) from ok where inicio < now()),
    'cancelados', (select count(*) from anio where estado = 'cancelado'),
    'canceladosPor', coalesce((select jsonb_object_agg(coalesce(cancelado_por, 'otro'), n) from (select cancelado_por, count(*) n from anio where estado = 'cancelado' group by 1) x), '{}'::jsonb),
    'hoy', (select count(*) from ok where dia = p_hoy),
    'semana', (select count(*) from ok where dia >= date_trunc('week', p_hoy)::date and dia < date_trunc('week', p_hoy)::date + 7),
    'mes', (select count(*) from ok where date_trunc('month', dia) = date_trunc('month', p_hoy)),
    'porMes', (select jsonb_agg(coalesce(n, 0) order by m) from generate_series(1, 12) m
               left join (select extract(month from dia)::int mm, count(*) n from ok group by 1) x on x.mm = m),
    'porBarbero', coalesce((select jsonb_object_agg(barbero, n) from (select barbero, count(*) n from ok group by 1) x), '{}'::jsonb),
    'porSucursal', coalesce((select jsonb_object_agg(sucursal, n) from (select sucursal, count(*) n from ok group by 1) x), '{}'::jsonb),
    'porServicio', coalesce((select jsonb_object_agg(servicio, n) from (select servicio, count(*) n from ok group by 1) x), '{}'::jsonb),
    'porOrigen', coalesce((select jsonb_object_agg(origen, n) from (select origen, count(*) n from ok group by 1) x), '{}'::jsonb),
    'sobreturnos', (select count(*) from ok where sobreturno),
    'clientes', (select count(distinct telefono) from ok where telefono is not null),
    'clientesQueVolvieron', (select count(*) from (select telefono from ok where telefono is not null group by 1 having count(*) > 1) x),
    'porDiaSemana', (select jsonb_agg(coalesce(n, 0) order by d) from generate_series(0, 6) d
                     left join (select extract(dow from dia)::int dd, count(*) n from ok group by 1) x on x.dd = d),
    'porHora', coalesce((select jsonb_object_agg(h, n) from (select extract(hour from inicio at time zone 'America/Argentina/Buenos_Aires')::int h, count(*) n from ok group by 1) x), '{}'::jsonb)
  );
$$;

revoke execute on function public.panel_estadisticas(date) from public, anon, authenticated;
grant execute on function public.panel_estadisticas(date) to service_role;

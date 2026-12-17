-- =====================================================================
-- Calculadora HC EPOC · CS Sárdoma (CS01) y CS Chapela (CS02) · año 2026
-- Esquema de base de datos para Supabase (PostgreSQL).
-- Ejecutar UNA vez en: Supabase > SQL Editor > New query > Run.
-- Es idempotente: se puede volver a ejecutar sin perder datos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Perfiles: qué centro tiene asignado cada usuario
-- ---------------------------------------------------------------------
create table if not exists public.perfiles (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  email     text not null,
  nombre    text,
  centro    text not null check (centro in ('CS01','CS02','TODOS')),
  rol       text not null default 'enfermeria' check (rol in ('enfermeria','investigador','admin')),
  creado    timestamptz not null default now()
);

-- Funciones auxiliares para las políticas (security definer evita recursión en RLS)
create or replace function public.mi_centro() returns text
language sql stable security definer set search_path = public as
$$ select centro from public.perfiles where user_id = auth.uid() $$;

create or replace function public.soy_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select rol = 'admin' from public.perfiles where user_id = auth.uid()), false) $$;

-- ---------------------------------------------------------------------
-- 2. Factores de emisión (equivalente a la hoja «Factores» del Excel)
-- ---------------------------------------------------------------------
create table if not exists public.factores (
  grupo   text not null check (grupo in ('transporte','actividad')),
  clave   text not null,
  etiqueta text not null,
  valor   numeric not null check (valor >= 0),
  unidad  text not null,
  fuente  text,
  orden   int not null default 0,
  primary key (grupo, clave)
);

insert into public.factores (grupo, clave, etiqueta, valor, unidad, fuente, orden) values
  ('transporte','Coche particular','Coche particular',0.144,'kg CO₂-eq/km','Clairotte et al., turismo medio europeo',1),
  ('transporte','Taxi/VTC','Taxi/VTC',0.144,'kg CO₂-eq/km','Igual que coche particular (protocolo)',2),
  ('transporte','Moto/ciclomotor','Moto/ciclomotor',0.120,'kg CO₂-eq/km','Clairotte et al., vehículos categoría L',3),
  ('transporte','Autobús','Autobús',0.049,'kg CO₂-eq/pasajero·km','IDAE, autobús urbano',4),
  ('transporte','Tren','Tren',0.033,'kg CO₂-eq/pasajero·km','IDAE, cercanías',5),
  ('transporte','Transporte público (sin especificar)','Transporte público (sin especificar)',0.049,'kg CO₂-eq/pasajero·km','SUPUESTO: se asimila a autobús',6),
  ('transporte','A pie','A pie',0,'kg CO₂-eq/km','Modo activo',7),
  ('transporte','Bicicleta','Bicicleta',0,'kg CO₂-eq/km','Modo activo',8),
  ('transporte','Otro','Otro',0.144,'kg CO₂-eq/km','SUPUESTO: se asimila a coche; describir en Observaciones',9),
  ('actividad','consulta','Consulta (AP o Neumología)',2.3,'kg CO₂-eq/consulta','Nicolet et al., 2022 (47,8 % de 4,8 kg)',1),
  ('actividad','espirometria','Espirometría con prueba broncodilatadora',0.1652,'kg CO₂-eq/prueba','0,0075 + 0,1225 + 0,0352',2),
  ('actividad','analitica','Analítica sanguínea / hemograma',0.116,'kg CO₂-eq/analítica','McAlister et al.',3),
  ('actividad','pmdi','Envase pMDI',17.59,'kg CO₂-eq/envase','De Boer et al., media de 22 pMDI',4),
  ('actividad','dpi','Envase DPI',0.684,'kg CO₂-eq/envase','De Boer et al., media de 23 DPI',5),
  ('actividad','smi','Envase SMI',0.780,'kg CO₂-eq/envase','Hänsel et al., Respimat',6),
  ('actividad','dia_ingreso','Día de ingreso hospitalario',117,'kg CO₂-eq/día','Prasad et al., 2021 (700 kg / 6 días)',7)
on conflict (grupo, clave) do nothing;

-- ---------------------------------------------------------------------
-- 3. Pacientes: una fila por paciente (equivalente a la hoja «Recogida»)
-- ---------------------------------------------------------------------
create table if not exists public.pacientes (
  id_paciente text primary key check (id_paciente ~ '^CS0[12]-[0-9]{3,4}$'),
  centro      text not null check (centro in ('CS01','CS02')),

  -- Control (amarillo)
  estado      text not null default 'Pendiente'
              check (estado in ('Pendiente','Completada','No localizable','Retirado')),
  n_intentos  int check (n_intentos between 0 and 10),
  fecha_ultimo_intento date,
  observaciones text check (char_length(observaciones) <= 1000),

  -- Historia clínica (IANUS), año 2026 (azul)
  edad               int check (edad between 18 and 110),
  edad_diagnostico   int check (edad_diagnostico between 18 and 110),
  diagnosticado_anio boolean,          -- ¿Diagnóstico de EPOC realizado en 2026?
  hemograma          boolean,          -- Analítica/hemograma en 2026
  espiro_diag        boolean,          -- Espirometría diagnóstica realizada
  n_pmdi             int check (n_pmdi >= 0),
  n_dpi              int check (n_dpi >= 0),
  n_smi              int check (n_smi >= 0),
  n_cons_ap          int check (n_cons_ap >= 0),
  n_cons_neumo       int check (n_cons_neumo >= 0),
  n_espiro_control   int check (n_espiro_control >= 0),
  n_ingresos         int check (n_ingresos >= 0),
  dias_ingreso       int check (dias_ingreso >= 0),

  -- Encuesta · Bloque A · Diagnóstico (solo si diagnosticado en 2026) (verde)
  dx_espiro_repetida     boolean,
  dx_visitas_solo_espiro int check (dx_visitas_solo_espiro >= 0),
  dx_transp text, dx_km numeric check (dx_km >= 0), dx_n_acomp int check (dx_n_acomp between 0 and 3),
  dx_ac1_transp text, dx_ac1_km numeric check (dx_ac1_km >= 0),
  dx_ac2_transp text, dx_ac2_km numeric check (dx_ac2_km >= 0),
  dx_ac3_transp text, dx_ac3_km numeric check (dx_ac3_km >= 0),

  -- Encuesta · Bloque B · Centro de salud
  ap_transp text, ap_km numeric check (ap_km >= 0), ap_n_acomp int check (ap_n_acomp between 0 and 3),
  ap_ac1_transp text, ap_ac1_km numeric check (ap_ac1_km >= 0),
  ap_ac2_transp text, ap_ac2_km numeric check (ap_ac2_km >= 0),
  ap_ac3_transp text, ap_ac3_km numeric check (ap_ac3_km >= 0),

  -- Encuesta · Bloque C · Neumología (solo si tuvo consultas)
  neumo_transp text, neumo_km numeric check (neumo_km >= 0), neumo_n_acomp int check (neumo_n_acomp between 0 and 3),
  neumo_ac1_transp text, neumo_ac1_km numeric check (neumo_ac1_km >= 0),
  neumo_ac2_transp text, neumo_ac2_km numeric check (neumo_ac2_km >= 0),
  neumo_ac3_transp text, neumo_ac3_km numeric check (neumo_ac3_km >= 0),

  -- Resultado calculado por la aplicación al guardar (js/calc.js). Se puede recalcular siempre desde los datos.
  hc_dx numeric, hc_trat numeric, hc_seg numeric, hc_hosp numeric, hc_total numeric, hc_desplaz numeric,
  revision text,

  -- Trazabilidad
  creado        timestamptz not null default now(),
  actualizado   timestamptz not null default now(),
  actualizado_por text,

  constraint centro_coherente check (left(id_paciente, 4) = centro)
);

-- Caracterización clínica del paciente (HCE, azul). No intervienen en el cálculo de la huella.
-- Se añaden con ALTER para que el script también actualice una base ya creada.
alter table public.pacientes
  add column if not exists n_exac_moderadas int     check (n_exac_moderadas >= 0),              -- Agudizaciones moderadas (sin ingreso) en el año del estudio
  add column if not exists charlson         int     check (charlson between 0 and 37),          -- Índice de comorbilidad de Charlson (puntuación total)
  add column if not exists mmrc             int     check (mmrc between 0 and 4),                -- Disnea, escala mMRC
  add column if not exists fev1_postbd      numeric check (fev1_postbd >= 0 and fev1_postbd <= 150), -- FEV1 post-BD, % del teórico
  add column if not exists riesgo_gesepoc   text    check (riesgo_gesepoc in ('Bajo','Alto')),   -- Nivel de riesgo GesEPOC
  add column if not exists fenotipo_gesepoc text    check (fenotipo_gesepoc in
      ('No agudizador','Agudizador no eosinofílico','Agudizador eosinofílico'));            -- Fenotipo GesEPOC (solo alto riesgo)

-- Transportes válidos (deben existir en la tabla de factores)
create or replace function public.validar_transportes() returns trigger
language plpgsql as $$
declare c text; v text;
begin
  -- El código y el centro de un paciente solo los cambia un administrador
  if tg_op = 'UPDATE' and (new.id_paciente <> old.id_paciente or new.centro <> old.centro)
     and auth.uid() is not null and not public.soy_admin() then
    raise exception 'No se puede cambiar el código ni el centro del paciente';
  end if;
  foreach c in array array['dx_transp','dx_ac1_transp','dx_ac2_transp','dx_ac3_transp',
                           'ap_transp','ap_ac1_transp','ap_ac2_transp','ap_ac3_transp',
                           'neumo_transp','neumo_ac1_transp','neumo_ac2_transp','neumo_ac3_transp'] loop
    v := to_jsonb(new) ->> c;
    if v is not null and not exists (select 1 from public.factores where grupo = 'transporte' and clave = v) then
      raise exception 'Medio de transporte no válido en %: %', c, v;
    end if;
  end loop;
  new.actualizado := now();
  new.actualizado_por := coalesce(auth.jwt() ->> 'email', new.actualizado_por);
  return new;
end $$;

drop trigger if exists trg_validar on public.pacientes;
create trigger trg_validar before insert or update on public.pacientes
  for each row execute function public.validar_transportes();

-- ---------------------------------------------------------------------
-- 4. Historial de cambios (auditoría: quién cambió qué y cuándo)
-- ---------------------------------------------------------------------
create table if not exists public.pacientes_historial (
  id          bigint generated always as identity primary key,
  id_paciente text not null,
  operacion   text not null,
  usuario     text,
  fecha       timestamptz not null default now(),
  antes       jsonb,
  despues     jsonb
);

create or replace function public.registrar_historial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.pacientes_historial (id_paciente, operacion, usuario, antes, despues)
  values (coalesce(new.id_paciente, old.id_paciente), tg_op, auth.jwt() ->> 'email',
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

drop trigger if exists trg_historial on public.pacientes;
create trigger trg_historial after insert or update or delete on public.pacientes
  for each row execute function public.registrar_historial();

-- ---------------------------------------------------------------------
-- 5. Seguridad a nivel de fila (RLS)
--    · Usuario con centro 'TODOS' (p. ej. enfermería de Neumología, que recoge los
--      datos de ambos centros): ve y edita los pacientes de CS01 y CS02.
--    · Usuario con centro 'CS01' o 'CS02': solo ve y edita los de su centro.
--    · Cualquier usuario da de alta pacientes en sus centros (sin límite); solo admin los borra.
--    · Admin: todo.
-- ---------------------------------------------------------------------
alter table public.perfiles            enable row level security;
alter table public.factores            enable row level security;
alter table public.pacientes           enable row level security;
alter table public.pacientes_historial enable row level security;

drop policy if exists perfil_propio on public.perfiles;
create policy perfil_propio on public.perfiles for select to authenticated
  using (user_id = auth.uid() or public.soy_admin());

drop policy if exists factores_leer on public.factores;
create policy factores_leer on public.factores for select to authenticated using (true);
drop policy if exists factores_admin on public.factores;
create policy factores_admin on public.factores for all to authenticated
  using (public.soy_admin()) with check (public.soy_admin());

drop policy if exists pac_leer on public.pacientes;
create policy pac_leer on public.pacientes for select to authenticated
  using (centro = public.mi_centro() or public.mi_centro() = 'TODOS' or public.soy_admin());

drop policy if exists pac_editar on public.pacientes;
create policy pac_editar on public.pacientes for update to authenticated
  using (centro = public.mi_centro() or public.mi_centro() = 'TODOS' or public.soy_admin())
  with check (centro = public.mi_centro() or public.mi_centro() = 'TODOS' or public.soy_admin());

-- Alta de pacientes: cualquier usuario, en los centros a los que tiene acceso. Sin límite de número.
drop policy if exists pac_admin_insert on public.pacientes;
drop policy if exists pac_insertar on public.pacientes;
create policy pac_insertar on public.pacientes for insert to authenticated
  with check (centro = public.mi_centro() or public.mi_centro() = 'TODOS' or public.soy_admin());
drop policy if exists pac_admin_delete on public.pacientes;
create policy pac_admin_delete on public.pacientes for delete to authenticated
  using (public.soy_admin());

drop policy if exists hist_admin on public.pacientes_historial;
create policy hist_admin on public.pacientes_historial for select to authenticated
  using (public.soy_admin());

-- Permisos explícitos (las políticas RLS de arriba restringen qué filas ve y edita cada usuario)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.pacientes to authenticated;
grant select, insert, update, delete on public.factores to authenticated;
grant select on public.perfiles, public.pacientes_historial to authenticated;
grant execute on function public.mi_centro(), public.soy_admin() to authenticated;
-- El usuario anónimo no tiene acceso a nada
revoke all on public.pacientes, public.pacientes_historial, public.perfiles, public.factores from anon;
-- El historial solo se escribe desde el trigger
revoke insert, update, delete on public.pacientes_historial from authenticated;

-- ---------------------------------------------------------------------
-- 6. Códigos de estudio
--    No se precargan: la enfermería da de alta cada paciente desde la aplicación
--    con el código que asignó el médico (CS01-001, CS01-002…). No hay número máximo:
--    los 100 por centro son el objetivo del estudio, no un límite.
--    Admite 3 o 4 cifras, por si algún centro superase los 999 pacientes.
-- ---------------------------------------------------------------------
alter table public.pacientes drop constraint if exists pacientes_id_paciente_check;
alter table public.pacientes add constraint pacientes_id_paciente_check
  check (id_paciente ~ '^CS0[12]-[0-9]{3,4}$');

-- Si se ejecutó una versión anterior de este script que precargaba 200 códigos vacíos,
-- esto borra solo los que siguen sin ningún dato (estado Pendiente y sin modificar).
delete from public.pacientes
where estado = 'Pendiente' and n_intentos is null and edad is null and observaciones is null
  and actualizado_por is null;

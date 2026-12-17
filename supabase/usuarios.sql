-- =====================================================================
-- Alta de usuarios y asignación de centro.
--
-- Paso 1 (en el panel, no aquí): Authentication > Users > Add user > Create new user
--         con el correo y una contraseña provisional, marcando «Auto Confirm User».
-- Paso 2: editar y ejecutar este script en SQL Editor para asignar el centro.
--
-- centro: 'TODOS' (ve y edita pacientes de ambos centros), 'CS01' (solo Sárdoma) o 'CS02' (solo Chapela)
-- rol:    'enfermeria', 'investigador' o 'admin' (admin además puede crear/borrar pacientes,
--         cambiar factores y ver el historial de cambios)
--
-- La recogida la hace enfermería de Neumología para los dos centros: centro 'TODOS'.
-- =====================================================================

insert into public.perfiles (user_id, email, nombre, centro, rol)
select u.id, u.email, v.nombre, v.centro, v.rol
from (values
  -- Fase de prueba: solo Additum y los dos investigadores de Neumología.
  -- Sustituya los tres correos por los reales (igual que en Authentication > Users).
  -- correo                              nombre visible                     centro   rol
  ('svazquez@additum.es',          'Sergio Vázquez (Additum)',         'TODOS', 'admin'),
  ('Jose.Alberto.Fernandez.Villar@sergas.es','Dr. Alberto Fernández Villar',     'TODOS', 'investigador'),
  ('Cristina.Represas.Represas@sergas.es',        'Dra. Cristina Represas',           'TODOS', 'investigador')

  -- Más adelante, para añadir más personas, ponga una coma al final de la línea
  -- anterior y añada líneas como estas (quitando los dos guiones del principio):
  -- ('enfermeria1.neumo@EJEMPLO.es',   'Enfermería Neumología 1',          'TODOS', 'enfermeria'),
  -- ('investigador.sardoma@EJEMPLO.es','Dr. Carlos Cabal (CS Sárdoma)',    'CS01',  'investigador'),
  -- ('investigador.chapela@EJEMPLO.es','Dra. Susana Daviña (CS Chapela)',  'CS02',  'investigador')
) as v(email, nombre, centro, rol)
join auth.users u on lower(u.email) = lower(v.email)
on conflict (user_id) do update
  set centro = excluded.centro, rol = excluded.rol, nombre = excluded.nombre, email = excluded.email;

-- Comprobación: usuarios sin centro asignado (no podrán ver nada)
select u.email, p.centro, p.rol
from auth.users u left join public.perfiles p on p.user_id = u.id
order by p.centro nulls first, u.email;

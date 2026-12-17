# Puesta en marcha

Pasos para dejar la calculadora funcionando en la nube. Se hace una sola vez y lleva unos 45 minutos.

| Pieza | Servicio | Coste |
|---|---|---|
| Página web (la calculadora) | GitHub Pages, repositorio `HC_EPOC` | Gratis |
| Base de datos y usuarios | Supabase (PostgreSQL), región UE (Fráncfort) | Gratis (plan Free) o 25 $/mes (plan Pro, con copias diarias) |

---

## 1. Crear la base de datos en Supabase

1. Cree una cuenta en <https://supabase.com>. Use una cuenta institucional; si la base la va a custodiar el IISGS, mejor que la cree el equipo del investigador principal (ver el apartado 6).
2. **New project**:
   - Name: `hc-epoc-vigo`
   - Database password: genere una y guárdela en un gestor de contraseñas.
   - **Region: Central EU (Frankfurt)**. Es obligatorio para que los datos se queden en la UE.
3. Cuando el proyecto esté listo, abra **SQL Editor → New query**, pegue el contenido de [supabase/schema.sql](supabase/schema.sql) y pulse **Run**. Se crean:
   - la tabla `pacientes`, vacía: los pacientes se dan de alta desde la aplicación, sin número máximo (los 100 por centro son el objetivo, no un límite);
   - la tabla `factores` con los factores de emisión del protocolo;
   - el historial de cambios (`pacientes_historial`);
   - las reglas de acceso: la enfermería de Neumología (centro `TODOS`) ve y edita los pacientes de ambos centros; un usuario de un solo centro (`CS01` o `CS02`) solo ve los suyos.
4. **Authentication → Sign In / Providers → Email**:
   - desactive **Allow new users to sign up**: solo usted da de alta a los usuarios;
   - desactive **Confirm email**, o marque «Auto Confirm User» al crear cada usuario.
5. **Authentication → Users → Add user → Create new user**: cree un usuario por persona (enfermeras de Neumología, investigadores de los centros, investigador principal) con una contraseña provisional.
6. Edite los correos en [supabase/usuarios.sql](supabase/usuarios.sql) y ejecútelo en el SQL Editor para asignar el centro y el rol de cada usuario. La consulta final debe mostrar todos los usuarios con un centro asignado.
7. En **Project Settings → API**, copie la **Project URL** y la clave **anon public**.

> Use la clave **anon**. La clave `service_role` salta todas las reglas de seguridad y nunca debe ir en la página.

## 2. Conectar la página con la base de datos

Edite [js/config.js](js/config.js):

```js
SUPABASE_URL: 'https://xxxxxxxx.supabase.co',
SUPABASE_ANON_KEY: 'eyJhbGciOi...',
CONTACTO_SOPORTE: 'nombre y correo o extensión de contacto',
```

Con estos dos valores vacíos la aplicación funciona en **modo demostración**: guarda los datos solo en el navegador. Sirve para enseñarla o para formar al personal.

## 3. Publicar en GitHub Pages

```bash
git add -A
git commit -m "Calculadora HC EPOC v2: recogida multi-paciente con base de datos"
git push
```

En GitHub, abra el repositorio `HC_EPOC` → **Settings → Pages → Source: Deploy from a branch → main / (root) → Save**. En uno o dos minutos la aplicación queda publicada en:

**https://svazquez-additum.github.io/HC_EPOC/**

GitHub Pages gratuito exige que el repositorio sea público. Eso no expone ningún dato:

- en el repositorio solo está el código;
- la clave `anon` es pública por diseño;
- los datos están en Supabase, detrás del inicio de sesión y de las reglas de acceso por centro.

Si prefieren un repositorio privado, Netlify o Cloudflare Pages permiten publicarlo gratis: se conecta el repositorio y no hay que compilar nada.

## 4. Probar antes de entregarla

1. **Desde los ordenadores del SERGAS donde se va a trabajar** (Neumología del Hospital Álvaro Cunqueiro y, si los investigadores la van a consultar, los dos centros de salud). Abra la URL, entre con un usuario de prueba y guarde un paciente. Las redes corporativas a veces bloquean dominios. Si `*.github.io` o `*.supabase.co` están bloqueados:
   - pida a informática del área que los permita, o
   - publique la página en otro dominio (Netlify o un dominio propio).
2. Compruebe que un usuario de enfermería de Neumología ve y puede guardar pacientes de CS01 y de CS02, y que un usuario de un solo centro (p. ej. CS01) no ve los de CS02.
3. Antes de empezar, borre los pacientes de prueba en **Table Editor → pacientes** (seleccione las filas → Delete). Así los códigos reales empiezan desde CS01-001 y CS02-001.

## 5. Cómo se entrega al equipo

- Envíe a cada persona su usuario por correo y la contraseña provisional por otro canal (teléfono o en mano).
- Envíe la URL y la [guía de enfermería](GUIA_ENFERMERIA.md), o imprímala.
- Haga una sesión breve de formación (unos 20 minutos) con el modo demostración o con un paciente de prueba.
- Recomiende guardar la URL en favoritos del navegador del puesto.

No hay nada que instalar: funciona en Edge o Chrome, en el ordenador del centro o en una tableta.

## 6. Protección de datos: revisar antes del inicio

La base contiene datos de salud **seudonimizados** (solo el código de estudio, sin nombre, NHC, fecha de nacimiento ni contacto). Aun así, el RGPD los sigue tratando como datos personales. Para cumplir el protocolo hay que:

- **Decidir quién es el titular de la cuenta de Supabase.** El protocolo (6.5) dice que Additum recibe la base ya anonimizada al final y no accede antes. Si la cuenta es de Additum, Additum técnicamente puede ver los datos seudonimizados durante la recogida. Hay dos opciones:
  - **Recomendada:** que el proyecto de Supabase lo cree y administre el equipo del investigador principal (IISGS/NeumoVigo), y que Additum solo dé soporte técnico.
  - Si lo administra Additum: firmar un **encargo de tratamiento** con el IISGS y comunicarlo al CEIm, si procede.
- Supabase ofrece un DPA (acuerdo de tratamiento de datos) conforme al RGPD. Acéptelo en **Organization → Legal Documents**.
- La tabla de correspondencia (código ↔ paciente) **nunca** entra en esta herramienta: la custodia el médico, como dice el protocolo.

## 7. Durante la recogida

- **Copias de seguridad:**
  - El plan Free no tiene copias automáticas. Exporte el CSV completo (usuario admin → Pacientes → Exportar CSV) al final de cada semana y guárdelo en una ubicación segura.
  - El plan Pro (25 $/mes) hace copias diarias. Para un mes de recogida compensa.
- **Pausa por inactividad:** en el plan Free, los proyectos sin uso durante 7 días se pausan. Se reactivan desde el panel con un clic, sin perder datos. Téngalo en cuenta entre la puesta en marcha y el inicio.
- **Historial:** cada cambio queda en `pacientes_historial`, con quién lo hizo y cuándo, y con el valor anterior y el nuevo. Solo lo ve el rol admin, en Table Editor o por SQL.
- **Cambiar un factor de emisión:** edite la tabla `factores` en Table Editor. La aplicación lo aplica la próxima vez que cada usuario entre.

## 8. Cierre y cesión de datos (protocolo 6.5)

1. Compruebe que no quedan pacientes «Completada» con datos por revisar (pestaña Pacientes → filtro «Con avisos»).
2. El investigador principal exporta el CSV completo. Contiene solo códigos de estudio, sin identificadores.
3. Se elimina la columna `Observaciones` o se revisa a mano, y el CSV se cede a Additum para el análisis.
4. Al terminar el estudio, se borra el proyecto de Supabase (**Settings → General → Delete project**) según el plan de conservación de datos aprobado.

## Estructura del repositorio

```
index.html              Página de la aplicación
css/estilos.css         Estilos
js/config.js            Configuración (URL y clave de Supabase, año, centros)
js/calc.js              Motor de cálculo (única implementación de las fórmulas)
js/db.js                Acceso a datos (Supabase o modo demostración)
js/app.js               Pantallas: acceso, pacientes, ficha, resumen, ayuda, exportación
supabase/schema.sql     Tablas, reglas de seguridad, factores y formato de los códigos
supabase/usuarios.sql   Asignación de centro y rol a cada usuario
legacy/                 Calculadora anterior (un solo paciente, sin base de datos)
```

/*
 * Aplicación de recogida de datos y cálculo de huella de carbono · EPOC (año en js/config.js)
 * Vistas: inicio de sesión · Pacientes · Ficha de paciente · Resumen · Ayuda
 */
(function () {
  'use strict';
  var CFG = window.HC_CONFIG, HC = window.HC;
  var ANIO = CFG.ANIO;
  var db = window.crearDB();
  var $app = document.getElementById('app');

  var estado = {
    perfil: null, F: null, filasFactores: [], pacientes: [],
    vista: 'pacientes', filtroEstado: '', filtroTexto: '', filtroCentro: '',
    actual: null, original: null, sucio: false
  };

  // ------------------------------------------------------------ utilidades
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n, d) {
    if (n === null || n === undefined || n === '' || isNaN(n)) return '—';
    return Number(n).toLocaleString('es-ES', { minimumFractionDigits: d === undefined ? 1 : d, maximumFractionDigits: d === undefined ? 1 : d });
  }
  function fmtFecha(iso) {
    if (!iso || iso.indexOf('1970') === 0) return '—';
    var d = new Date(iso);
    return d.toLocaleDateString('es-ES') + ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }
  function toast(msg, tipo, ms) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = tipo || '';
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.className = 'oculto'; }, ms || 3500);
  }
  function nombreCentro(c) { return CFG.CENTROS[c] || (c === 'TODOS' ? 'CS Sárdoma y CS Chapela' : c); }
  function veAmbos() { return estado.perfil && (estado.perfil.rol === 'admin' || estado.perfil.centro === 'TODOS'); }

  function manejarError(e) {
    if (e && e.message === 'SESION') {
      toast('La sesión ha caducado. Vuelva a entrar; los cambios sin guardar se han conservado en este navegador.', 'error', 7000);
      pintarLogin();
      return;
    }
    toast(e && e.message ? e.message : String(e), 'error', 7000);
    console.error(e);
  }

  // ------------------------------------------------------------ cierre por inactividad
  var temporizadorInactividad;
  function reiniciarInactividad() {
    clearTimeout(temporizadorInactividad);
    if (!db.haySesion()) return;
    temporizadorInactividad = setTimeout(function () {
      if (estado.sucio) guardarBorrador();
      db.salir().then(function () {
        pintarLogin('Sesión cerrada tras ' + CFG.MINUTOS_INACTIVIDAD + ' minutos sin actividad.');
      });
    }, CFG.MINUTOS_INACTIVIDAD * 60000);
  }
  ['click', 'keydown'].forEach(function (ev) { document.addEventListener(ev, reiniciarInactividad, { passive: true }); });

  window.addEventListener('beforeunload', function (e) {
    if (estado.sucio) { guardarBorrador(); e.preventDefault(); e.returnValue = ''; }
  });

  // ------------------------------------------------------------ inicio de sesión
  function pintarLogin(mensaje) {
    estado.perfil = null;
    $app.innerHTML =
      (db.demo ? avisoDemo() : '') +
      '<div class="login"><div class="tarjeta">' +
      '<div class="login-logos">' + LOGO_SERGAS + LOGO_ADDITUM + '</div>' +
      '<div class="login-titulo"><span class="etiqueta">Estudio · año ' + ANIO + '</span>' +
      '<h2>Huella de carbono en EPOC</h2>' +
      '<p class="nota">Centros de salud de Sárdoma y Chapela · Servicio de Neumología · Área Sanitaria de Vigo</p></div>' +
      '<form id="f-login" autocomplete="on">' +
      '<label for="l-email">Correo electrónico</label><input id="l-email" type="email" autocomplete="username" required>' +
      '<label for="l-pass">Contraseña</label><input id="l-pass" type="password" autocomplete="current-password" ' + (db.demo ? '' : 'required') + '>' +
      '<button class="btn" type="submit">Entrar</button>' +
      (mensaje ? '<div class="error">' + esc(mensaje) + '</div>' : '') +
      '<div id="l-error"></div>' +
      '</form>' +
      '<p class="nota" style="margin-top:16px">' + (db.demo
        ? 'Modo demostración: escriba cualquier correo. Entrará como enfermería de Neumología, con acceso a ambos centros. Si el correo contiene «sardoma» o «chapela», verá solo ese centro; si contiene «admin», entrará como administrador.'
        : '¿Ha olvidado la contraseña o no tiene usuario? Contacte con ' + esc(CFG.CONTACTO_SOPORTE) + '.') + '</p>' +
      '</div>' + pie() + '</div>';
    document.getElementById('f-login').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var btn = ev.target.querySelector('button');
      btn.disabled = true; btn.textContent = 'Entrando…';
      try {
        await db.entrar(document.getElementById('l-email').value, document.getElementById('l-pass').value);
        await arrancar();
      } catch (e) {
        document.getElementById('l-error').innerHTML = '<div class="error">' + esc(e.message) + '</div>';
        btn.disabled = false; btn.textContent = 'Entrar';
      }
    });
    document.getElementById('l-email').focus();
  }

  var LOGO_SERGAS = '<img class="logo-sergas" src="img/logo-sergas.png" alt="Servizo Galego de Saúde">';
  var LOGO_ADDITUM = '<img class="logo-additum" src="img/logo-additum.png" alt="Additum">';
  function pie() {
    return '<footer class="pie">Estudio de huella de carbono en EPOC · Área Sanitaria de Vigo · Servizo Galego de Saúde' +
      '<span>Desarrollo y soporte: Additum · ' + esc(CFG.CONTACTO_SOPORTE) + '</span></footer>';
  }
  function iniciales(s) {
    return String(s || '?').replace(/^(Dr|Dra)\.\s*/i, '').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(function (x) { return x[0].toUpperCase(); }).join('');
  }

  function avisoDemo() {
    return '<div class="aviso-demo"><strong>MODO DEMOSTRACIÓN.</strong> Los datos se guardan solo en este navegador. ' +
      'Para usar la base de datos en la nube, configure <code>js/config.js</code> (ver DESPLIEGUE.md). ' +
      '<button class="btn sec peq" id="btn-reset-demo" type="button">Reiniciar datos de prueba</button></div>';
  }

  async function arrancar() {
    try {
      estado.perfil = await db.perfil();
      estado.filasFactores = await db.factores();
      estado.F = HC.factoresDesdeFilas(estado.filasFactores);
      await recargarPacientes();
      // Los cambios no guardados de una sesión caducada siguen en el borrador y se ofrecen al reabrir la ficha
      estado.sucio = false; estado.actual = null;
      estado.vista = 'pacientes';
      pintarMarco();
      reiniciarInactividad();
    } catch (e) {
      if (e.message === 'SESION') return pintarLogin('La sesión ha caducado. Vuelva a entrar.');
      await db.salir();
      pintarLogin(e.message);
    }
  }

  async function recargarPacientes() {
    estado.pacientes = (await db.pacientes()).sort(ordenCodigo);
  }

  /** Orden natural de códigos: CS01-002 < CS01-150 < CS01-1000 < CS02-001. */
  function ordenCodigo(a, b) {
    var x = a.id_paciente.split("-"), y = b.id_paciente.split("-");
    return x[0] !== y[0] ? (x[0] < y[0] ? -1 : 1) : parseInt(x[1], 10) - parseInt(y[1], 10);
  }

  // ------------------------------------------------------------ marco general
  function pintarMarco() {
    var p = estado.perfil;
    $app.innerHTML =
      '<header class="barra">' + LOGO_SERGAS + '<span class="separador"></span>' +
      '<div class="titulo"><h1>Huella de carbono en EPOC · ' + ANIO + '</h1>' +
      '<div class="subtitulo">' + esc(nombreCentro(p.centro)) + ' · Área Sanitaria de Vigo</div></div><div class="espacio"></div>' +
      LOGO_ADDITUM +
      '<div class="usuario"><span class="avatar">' + esc(iniciales(p.nombre || p.email)) + '</span><div><div class="nombre">' + esc(p.nombre || p.email) + '</div>' +
      '<div class="rol">' + esc({ admin: 'Administración', investigador: 'Investigación', enfermeria: 'Enfermería' }[p.rol] || p.rol) + ' · ' + esc(p.centro === 'TODOS' ? 'ambos centros' : p.centro) + '</div></div></div>' +
      '<button id="btn-salir" type="button">Salir</button></header>' +
      (db.demo ? avisoDemo() : '') +
      '<nav class="pestanas">' +
      ['pacientes:Pacientes', 'resumen:Resumen del estudio', 'ayuda:Ayuda y factores'].map(function (s) {
        var k = s.split(':');
        return '<button type="button" data-vista="' + k[0] + '">' + k[1] + '</button>';
      }).join('') + '</nav><main id="vista"></main>' + pie();

    document.getElementById('btn-salir').onclick = async function () {
      if (estado.sucio && !confirm('Hay cambios sin guardar en ' + estado.actual.id_paciente + '. ¿Salir igualmente?')) return;
      estado.sucio = false;
      await db.salir();
      pintarLogin();
    };
    document.querySelectorAll('nav.pestanas button').forEach(function (b) {
      b.onclick = function () { irA(b.getAttribute('data-vista')); };
    });
    var reset = document.getElementById('btn-reset-demo');
    if (reset) reset.onclick = async function () {
      if (!confirm('¿Borrar todos los datos de prueba de este navegador?')) return;
      db.reiniciar(); estado.sucio = false; await recargarPacientes(); irA('pacientes');
    };
    irA(estado.vista);
  }

  function irA(vista) {
    if (estado.sucio && vista !== 'ficha') {
      if (!confirm('Hay cambios sin guardar en ' + estado.actual.id_paciente + '. ¿Descartarlos?')) return;
      descartarBorrador(estado.actual.id_paciente);
      estado.sucio = false;
    }
    estado.vista = vista;
    document.querySelectorAll('nav.pestanas button').forEach(function (b) {
      b.classList.toggle('activa', b.getAttribute('data-vista') === vista || (vista === 'ficha' && b.getAttribute('data-vista') === 'pacientes'));
    });
    window.scrollTo(0, 0);
    ({ pacientes: pintarPacientes, resumen: pintarResumen, ayuda: pintarAyuda, ficha: pintarFicha })[vista]();
  }

  // ------------------------------------------------------------ resultados por paciente
  function resultado(p) { return HC.calcular(p, estado.F); }

  /** Igual que el Excel: solo cuenta si Estado = Completada y hay datos de HCE. */
  function computables(lista) {
    return lista.filter(function (p) { return p.estado === 'Completada'; })
      .map(function (p) { return { p: p, r: resultado(p) }; })
      .filter(function (x) { return x.r; });
  }

  // ------------------------------------------------------------ vista: Pacientes
  function pintarPacientes() {
    var lista = estado.pacientes;
    var cuenta = { Pendiente: 0, Completada: 0, 'No localizable': 0, Retirado: 0 };
    var conAvisos = 0;
    lista.forEach(function (p) {
      cuenta[p.estado] = (cuenta[p.estado] || 0) + 1;
      if (p.estado === 'Completada' && HC.revisar(p).length) conAvisos++;
    });
    // El objetivo (100 por centro) es solo una referencia: se pueden registrar más pacientes.
    var objetivo = CFG.OBJETIVO_POR_CENTRO * centrosVisibles().length;
    var pctObj = objetivo ? Math.min(100, Math.round(100 * cuenta.Completada / objetivo)) : 0;

    var v = document.getElementById('vista');
    v.innerHTML =
      '<div class="kpis">' +
      kpi(cuenta.Completada, 'Completadas · objetivo ' + objetivo + ' (' + pctObj + ' %)', '<div class="progreso"><div style="width:' + pctObj + '%"></div></div>') +
      kpi(lista.length, 'Pacientes registrados') +
      kpi(cuenta.Pendiente, 'Pendientes') + kpi(cuenta['No localizable'], 'No localizables') + kpi(cuenta.Retirado, 'Retirados') +
      kpi(conAvisos, 'Completadas con datos por revisar', '', conAvisos ? 'mal' : '') +
      '</div>' +
      '<div class="tarjeta oculto" id="panel-nuevo"><h3>Nuevo paciente</h3>' +
      '<p class="explica nota">Solo pacientes con consentimiento informado firmado. Use el código de estudio que asignó el médico; la aplicación propone el siguiente libre.</p>' +
      '<form id="f-nuevo" class="filtros" autocomplete="off">' +
      (centrosVisibles().length > 1
        ? '<select id="n-centro">' + centrosVisibles().map(function (c) { return '<option value="' + c + '">' + c + ' · ' + esc(CFG.CENTROS[c]) + '</option>'; }).join('') + '</select>'
        : '<input type="hidden" id="n-centro" value="' + esc(centrosVisibles()[0]) + '"><strong>' + esc(nombreCentro(centrosVisibles()[0])) + '</strong>') +
      '<input id="n-codigo" type="text" style="width:130px" aria-label="Código de estudio">' +
      '<button class="btn" type="submit">Crear y abrir ficha</button>' +
      '<button class="btn sec" type="button" id="n-cancelar">Cancelar</button>' +
      '<span id="n-error" class="mal"></span></form></div>' +
      '<div class="filtros">' +
      '<input id="f-texto" type="search" placeholder="Buscar código (p. ej. 017)" value="' + esc(estado.filtroTexto) + '">' +
      '<select id="f-estado"><option value="">Todos los estados</option>' +
      ['Pendiente', 'Completada', 'No localizable', 'Retirado', 'Con avisos'].map(function (e) {
        return '<option' + (estado.filtroEstado === e ? ' selected' : '') + '>' + e + '</option>';
      }).join('') + '</select>' +
      (veAmbos() ? '<select id="f-centro"><option value="">Ambos centros</option>' + Object.keys(CFG.CENTROS).map(function (c) {
        return '<option value="' + c + '"' + (estado.filtroCentro === c ? ' selected' : '') + '>' + c + ' · ' + esc(CFG.CENTROS[c]) + '</option>';
      }).join('') + '</select>' : '') +
      '<span class="espacio" style="flex:1"></span>' +
      '<button class="btn peq" id="btn-nuevo" type="button">+ Nuevo paciente</button>' +
      '<button class="btn sec peq" id="btn-recargar" type="button">↻ Actualizar</button>' +
      '<button class="btn sec peq" id="btn-csv" type="button">Exportar CSV</button>' +
      '</div>' +
      '<div class="tabla-scroll"><table class="datos"><thead><tr>' +
      '<th>Código</th>' + (veAmbos() ? '<th>Centro</th>' : '') + '<th>Estado</th><th class="num">Intentos</th><th>Último intento</th>' +
      '<th class="num">HC total (kg CO₂-eq)</th><th>Revisión de datos</th><th>Última modificación</th>' +
      '</tr></thead><tbody id="t-pacientes"></tbody></table></div>' +
      '<p class="nota">Pulse en un paciente para abrir su ficha. ' + (veAmbos()
        ? 'Se muestran los pacientes de ambos centros; use el filtro de centro para ver solo uno.'
        : 'Solo se muestran los pacientes de ' + esc(nombreCentro(estado.perfil.centro)) + '.') + '</p>';

    document.getElementById('f-texto').oninput = function (e) { estado.filtroTexto = e.target.value; pintarFilas(); };
    document.getElementById('f-estado').onchange = function (e) { estado.filtroEstado = e.target.value; pintarFilas(); };
    var fc = document.getElementById('f-centro');
    if (fc) fc.onchange = function (e) { estado.filtroCentro = e.target.value; pintarFilas(); };
    document.getElementById('btn-recargar').onclick = async function () {
      try { await recargarPacientes(); pintarPacientes(); toast('Listado actualizado', 'bien'); } catch (e) { manejarError(e); }
    };
    document.getElementById('btn-csv').onclick = exportarCSV;
    document.getElementById('t-pacientes').onclick = function (e) {
      var tr = e.target.closest('tr[data-id]');
      if (tr) abrirFicha(tr.getAttribute('data-id'));
    };
    prepararNuevoPaciente();
    pintarFilas();
  }

  function centrosVisibles() {
    return veAmbos() ? Object.keys(CFG.CENTROS) : [estado.perfil.centro];
  }

  /** Siguiente código libre de un centro: el mayor número usado + 1 (CS01-001, CS01-002…). */
  function siguienteCodigo(centro) {
    var max = 0;
    estado.pacientes.forEach(function (p) {
      if (p.centro === centro) { var n = parseInt(p.id_paciente.split('-')[1], 10); if (n > max) max = n; }
    });
    return centro + '-' + String(max + 1).padStart(3, '0');
  }

  function prepararNuevoPaciente() {
    var panel = document.getElementById('panel-nuevo'), cod = document.getElementById('n-codigo');
    var centro = document.getElementById('n-centro'), err = document.getElementById('n-error');
    function proponer() { cod.value = siguienteCodigo(centro.value); err.textContent = ''; }
    document.getElementById('btn-nuevo').onclick = function () {
      panel.classList.remove('oculto');
      if (estado.filtroCentro && centro.tagName === 'SELECT') centro.value = estado.filtroCentro;
      proponer(); cod.focus(); cod.select();
    };
    document.getElementById('n-cancelar').onclick = function () { panel.classList.add('oculto'); };
    if (centro.tagName === 'SELECT') centro.onchange = proponer;
    document.getElementById('f-nuevo').onsubmit = async function (ev) {
      ev.preventDefault();
      var c = centro.value, id = cod.value.trim().toUpperCase();
      // Admite «17» o «017» y lo completa como CS01-017
      if (/^\d{1,4}$/.test(id)) id = c + '-' + id.padStart(3, '0');
      if (!/^CS0[12]-\d{3,4}$/.test(id)) { err.textContent = 'Formato: ' + c + '-001'; return; }
      if (id.slice(0, 4) !== c) { err.textContent = 'El código ' + id + ' no es del centro ' + c; return; }
      if (estado.pacientes.some(function (p) { return p.id_paciente === id; })) {
        err.textContent = 'El paciente ' + id + ' ya existe'; return;
      }
      try {
        var p = await db.crear(id, c);
        estado.pacientes.push(p);
        estado.pacientes.sort(ordenCodigo);
        toast('Paciente ' + id + ' creado', 'bien');
        abrirFicha(id);
      } catch (e) {
        if (e.message === 'DUPLICADO') {
          err.textContent = 'Otra persona acaba de crear ' + id + '. Pulse «Actualizar» y vuelva a intentarlo.';
        } else manejarError(e);
      }
    };
  }

  function kpi(valor, etiqueta, extra, clase) {
    return '<div class="kpi"><div class="v ' + (clase || '') + '">' + valor + '</div><div class="e">' + etiqueta + '</div>' + (extra || '') + '</div>';
  }

  function pintarFilas() {
    var t = estado.filtroTexto.trim().toUpperCase();
    var filas = estado.pacientes.filter(function (p) {
      if (t && p.id_paciente.indexOf(t) < 0) return false;
      if (estado.filtroCentro && p.centro !== estado.filtroCentro) return false;
      if (estado.filtroEstado === 'Con avisos') return p.estado === 'Completada' && HC.revisar(p).length > 0;
      if (estado.filtroEstado && p.estado !== estado.filtroEstado) return false;
      return true;
    });
    document.getElementById('t-pacientes').innerHTML = filas.map(function (p) {
      var r = resultado(p), av = HC.revisar(p);
      var rev = p.estado === 'Pendiente' ? '<span class="nota">—</span>'
        : p.estado !== 'Completada' ? '<span class="nota">No aplica</span>'
          : av.length ? '<span class="mal">' + esc(av[0]) + (av.length > 1 ? ' (+' + (av.length - 1) + ')' : '') + '</span>' : '<span class="ok">OK</span>';
      return '<tr data-id="' + esc(p.id_paciente) + '"><td><strong>' + esc(p.id_paciente) + '</strong></td>' +
        (veAmbos() ? '<td>' + esc(p.centro) + '</td>' : '') +
        '<td><span class="chip ' + esc(p.estado.replace(' ', '-')) + '">' + esc(p.estado) + '</span></td>' +
        '<td class="num">' + (p.n_intentos === null || p.n_intentos === undefined ? '—' : p.n_intentos) + '</td>' +
        '<td>' + (p.fecha_ultimo_intento ? new Date(p.fecha_ultimo_intento).toLocaleDateString('es-ES') : '—') + '</td>' +
        '<td class="num">' + (r ? fmt(r.hc_total) : '—') + '</td><td>' + rev + '</td>' +
        '<td class="nota">' + fmtFecha(p.actualizado) + (p.actualizado_por ? ' · ' + esc(p.actualizado_por.split('@')[0]) : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="8" class="nota">' + (estado.pacientes.length
      ? 'No hay pacientes con esos filtros.'
      : 'Todavía no hay pacientes. Pulse «+ Nuevo paciente» para dar de alta el primero.') + '</td></tr>';
  }

  // ------------------------------------------------------------ vista: Ficha
  var CLAVE_BORRADOR = 'hc_epoc_borrador_';
  function guardarBorrador() {
    if (estado.actual) sessionStorage.setItem(CLAVE_BORRADOR + estado.actual.id_paciente, JSON.stringify(estado.actual));
  }
  function descartarBorrador(id) { sessionStorage.removeItem(CLAVE_BORRADOR + id); }

  function abrirFicha(id) {
    var p = estado.pacientes.find(function (x) { return x.id_paciente === id; });
    if (!p) return;
    estado.original = p;
    estado.actual = JSON.parse(JSON.stringify(p));
    estado.sucio = false;
    estado.fase = 'general';
    var b = sessionStorage.getItem(CLAVE_BORRADOR + id);
    if (b) {
      var borrador = JSON.parse(b);
      if (borrador.actualizado === p.actualizado && confirm('Hay cambios sin guardar de ' + id + ' en este navegador. ¿Recuperarlos?')) {
        estado.actual = borrador; estado.sucio = true;
      } else descartarBorrador(id);
    }
    irA('ficha');
  }

  // Definición de los campos de historia clínica (columnas E..Q del Excel)
  var CAMPOS_HCE = [
    { k: 'edad', t: 'int', l: 'Edad (años)', min: 18, max: 110, a: 'Años cumplidos en la fecha de inclusión' },
    { k: 'edad_diagnostico', t: 'int', l: 'Edad al diagnóstico de EPOC', min: 18, max: 110 },
    { k: 'diagnosticado_anio', t: 'sino', l: '¿Diagnosticado de EPOC en ' + ANIO + '?', a: 'Si es «Sí», se pregunta el bloque A de la encuesta' },
    { k: 'hemograma', t: 'sino', l: 'Hemograma / analítica en ' + ANIO },
    { k: 'espiro_diag', t: 'sino', l: 'Espirometría diagnóstica realizada' },
    { k: 'n_pmdi', t: 'int', l: 'Envases pMDI dispensados', a: 'Presurizados (cartucho con propelente)' },
    { k: 'n_dpi', t: 'int', l: 'Envases DPI dispensados', a: 'Polvo seco' },
    { k: 'n_smi', t: 'int', l: 'Envases SMI dispensados', a: 'Niebla fina (Respimat)' },
    { k: 'n_cons_ap', t: 'int', l: 'Consultas AP por EPOC', a: 'Médico y enfermería' },
    { k: 'n_cons_neumo', t: 'int', l: 'Consultas de Neumología', a: 'Si es mayor que 0, se pregunta el bloque C' },
    { k: 'n_espiro_control', t: 'int', l: 'Espirometrías de control' },
    { k: 'n_exac_moderadas', t: 'int', l: 'Agudizaciones moderadas (sin ingreso)', a: 'Solo se registra: no suma a la huella (sus consultas ya están en AP/Neumología)' },
    { k: 'n_ingresos', t: 'int', l: 'Nº ingresos por EPOC', a: 'Agudizaciones graves (con ingreso)' },
    { k: 'dias_ingreso', t: 'int', l: 'Días totales de ingreso' }
  ];

  // Fases de la ficha (como la calculadora original). «r» = componente de la huella que calcula la fase.
  var FASES = [
    { k: 'general', n: 'Información general', d: 'Control de la llamada, datos del paciente y caracterización clínica. Nada de esta fase suma a la huella.' },
    { k: 'dx', n: 'Diagnóstico', r: 'hc_dx', d: 'Solo suma si el diagnóstico de EPOC fue en ' + ANIO + ': consulta, espirometrías y desplazamientos.' },
    { k: 'trat', n: 'Tratamiento', r: 'hc_trat', d: 'Envases de inhaladores dispensados en ' + ANIO + ', clasificados por dispositivo.' },
    { k: 'seg', n: 'Seguimiento', r: 'hc_seg', d: 'Consultas de AP y Neumología, espirometrías de control, analítica y desplazamientos.' },
    { k: 'hosp', n: 'Ingresos', r: 'hc_hosp', d: 'Ingresos hospitalarios por EPOC (agudizaciones graves) en ' + ANIO + '.' },
    { k: 'res', n: 'Resultados', d: 'Huella de carbono del paciente en ' + ANIO + ', por fase.' }
  ];

  function defHCE(k) { return CAMPOS_HCE.find(function (c) { return c.k === k; }); }
  function campoHCE(k) {
    var c = defHCE(k);
    return c.t === 'sino' ? campoSiNo(c.k, c.l, c.a) : campoNum(c.k, c.l, 'int', c);
  }
  function fuente(tipo) {
    return '<span class="fuente ' + tipo + '">' + { hce: 'Historia clínica · IANUS', enc: 'Encuesta telefónica', ctl: 'Gestión de la llamada' }[tipo] + '</span>';
  }
  function sub(tipo, titulo, cuerpo, explica) {
    return '<div class="sub ' + tipo + '"><div class="sub-cab">' + fuente(tipo) + '<h4>' + titulo + '</h4></div>' +
      (explica ? '<p class="explica">' + explica + '</p>' : '') + cuerpo + '</div>';
  }

  /** Campos que hay que rellenar en cada fase (según lo que proceda para este paciente). */
  function camposFase(k, p) {
    function viajeK(b) {
      var l = [b + '_transp', b + '_km', b + '_n_acomp'];
      for (var i = 1; i <= Math.min(3, HC.num(p[b + '_n_acomp'])); i++) l.push(b + '_ac' + i + '_transp', b + '_ac' + i + '_km');
      return l;
    }
    switch (k) {
      case 'general': return ['edad', 'edad_diagnostico', 'diagnosticado_anio', 'n_exac_moderadas', 'charlson', 'mmrc', 'fev1_postbd', 'riesgo_gesepoc']
        .concat(p.riesgo_gesepoc === 'Alto' ? ['fenotipo_gesepoc'] : []);
      case 'dx': return ['espiro_diag'].concat(HC.si(p.diagnosticado_anio) ? ['dx_espiro_repetida', 'dx_visitas_solo_espiro'].concat(viajeK('dx')) : []);
      case 'trat': return ['n_pmdi', 'n_dpi', 'n_smi'];
      case 'seg': return ['n_cons_ap', 'n_cons_neumo', 'n_espiro_control', 'hemograma'].concat(viajeK('ap'), HC.num(p.n_cons_neumo) > 0 ? viajeK('neumo') : []);
      case 'hosp': return ['n_ingresos', 'dias_ingreso'];
    }
    return [];
  }

  function pintarFases() {
    var nav = document.getElementById('fases');
    if (!nav) return;
    var p = limpiar(estado.actual), r = HC.calcularParcial(p, estado.F), completo = !!resultado(p);
    nav.innerHTML = FASES.map(function (f, i) {
      var campos = camposFase(f.k, p);
      var hechos = campos.filter(function (c) { return !HC.vacio(p[c]); }).length;
      var est = f.k === 'res' ? (completo ? 'completa' : '') : hechos === campos.length ? 'completa' : hechos ? 'parcial' : '';
      var detalle = f.k === 'res' ? (completo ? fmt(r.hc_total) + ' kg' : 'Provisional')
        : hechos + '/' + campos.length + (f.r ? ' · ' + fmt(r[f.r]) + ' kg' : '');
      return '<button type="button" class="paso ' + est + (estado.fase === f.k ? ' activa' : '') + '" data-fase="' + f.k + '">' +
        '<span class="n">' + (est === 'completa' ? '✓' : i + 1) + '</span>' +
        '<span class="txt"><span class="t">' + f.n + '</span><span class="s">' + detalle + '</span></span></button>';
    }).join('');
  }

  function irFase(k) {
    estado.fase = k;
    document.querySelectorAll('section.fase').forEach(function (s) { s.classList.toggle('activa', s.getAttribute('data-panel') === k); });
    pintarFases();
    var cab = document.querySelector('.cabecera-ficha');
    if (cab && cab.getBoundingClientRect().top < 0) cab.scrollIntoView({ behavior: 'smooth' });
  }

  function seccionFase(k, cuerpo) {
    var i = FASES.findIndex(function (f) { return f.k === k; }), f = FASES[i];
    var ant = FASES[i - 1], sig = FASES[i + 1];
    return '<section class="fase' + (estado.fase === k ? ' activa' : '') + '" data-panel="' + k + '">' +
      '<header class="fase-cab"><span class="fase-num">Fase ' + (i + 1) + ' de ' + FASES.length + '</span>' +
      '<h3>' + f.n + '</h3><p>' + f.d + '</p></header>' + cuerpo +
      '<div class="nav-fase">' +
      (ant ? '<button type="button" class="btn sec" data-ir="' + ant.k + '">← ' + ant.n + '</button>' : '<span></span>') +
      (sig ? '<button type="button" class="btn" data-ir="' + sig.k + '">' + sig.n + ' →</button>' : '') +
      '</div></section>';
  }

  function pintarFicha() {
    var p = estado.actual;
    var v = document.getElementById('vista');
    v.innerHTML =
      '<div class="cabecera-ficha"><button class="btn sec peq" id="btn-volver" type="button">← Listado</button>' +
      '<div class="id-paciente"><h2>' + esc(p.id_paciente) + '</h2><span class="nota">' + esc(p.centro) + ' · ' + esc(nombreCentro(p.centro)) + '</span></div>' +
      '<span id="chip-estado"></span></div>' +
      '<nav class="fases" id="fases" aria-label="Fases de la ficha"></nav>' +
      '<div class="ficha"><form id="formulario" autocomplete="off" novalidate>' +

      seccionFase('general',
        sub('ctl', 'Control de la llamada',
          '<div class="rejilla">' +
          campoSelect('estado', 'Estado', ['Pendiente', 'Completada', 'No localizable', 'Retirado'], false) +
          campoNum('n_intentos', 'Nº intentos de llamada', 'int', { min: 0, max: 10 }) +
          '<div class="campo"><label for="c-fecha_ultimo_intento">Fecha del último intento</label>' +
          '<input id="c-fecha_ultimo_intento" type="date" data-campo="fecha_ultimo_intento" data-tipo="fecha" value="' + esc(p.fecha_ultimo_intento || '') + '"></div>' +
          '<div class="campo"><label>&nbsp;</label><button class="btn sec" type="button" id="btn-intento">+ Registrar intento hoy</button></div>' +
          '</div>' +
          '<div class="campo" style="margin-top:12px"><label for="c-observaciones">Observaciones (sin nombre, NHC, DNI, teléfono ni dirección)</label>' +
          '<textarea id="c-observaciones" rows="2" maxlength="1000" data-campo="observaciones" data-tipo="texto">' + esc(p.observaciones || '') + '</textarea></div>',
          'Solo pacientes con consentimiento informado firmado. Máximo 3 intentos de llamada en días y franjas distintos.') +
        sub('hce', 'Datos del paciente',
          '<div class="rejilla">' + ['edad', 'edad_diagnostico', 'diagnosticado_anio'].map(campoHCE).join('') + '</div>',
          'Rellenar <strong>antes de llamar</strong>. Si un dato no consta, déjelo en blanco; ponga 0 solo si la actividad no se produjo.') +
        sub('hce', 'Caracterización clínica (GesEPOC)',
          '<div class="rejilla">' +
          campoHCE('n_exac_moderadas') +
          campoNum('charlson', 'Índice de comorbilidad de Charlson', 'int', { min: 0, max: 37, a: 'Puntuación total. La EPOC ya suma 1 punto' }) +
          campoSelect('mmrc', 'Disnea (escala mMRC)', ['0', '1', '2', '3', '4'], true) +
          campoNum('fev1_postbd', 'FEV₁ post-BD (% del teórico)', 'dec', { min: 0, max: 150, a: 'Espirometría más reciente' }) +
          '<div id="w-riesgo-fenotipo" style="display:contents"></div>' +
          '</div><div id="sugerencia-riesgo" class="sugerencia"></div>',
          'Último valor registrado en la historia clínica. No interviene en la huella: sirve para describir a los pacientes y comparar subgrupos.') +
        sub('enc', 'Inicio de la llamada',
          '<div class="guion">«Buenos días. Le llamo del Servicio de Neumología del Hospital Álvaro Cunqueiro, en colaboración con su centro de salud de ' +
          esc(nombreCentro(p.centro).replace('CS ', '')) + ' y de parte del Dr./Dra. [nombre]. Usted aceptó participar en un estudio sobre la EPOC. Son unas pocas preguntas sobre cómo se desplaza a las consultas. ¿Le viene bien ahora?»</div>' +
          '<p class="explica">Kilómetros siempre de <strong>ida y vuelta</strong>. Si el paciente no conoce la distancia, pregunte el lugar de origen y calcúlela después con un mapa (no registre el lugar). ' +
          'Acompañantes: solo los que viajan <strong>por su cuenta</strong>; quien va en el mismo coche no se anota.</p>')) +

      seccionFase('dx',
        sub('hce', 'Pruebas diagnósticas', '<div class="rejilla">' + campoHCE('espiro_diag') + '</div>') +
        sub('enc', 'Desplazamientos al diagnóstico', '<div id="bloque-dx"></div>')) +

      seccionFase('trat',
        sub('hce', 'Inhaladores dispensados', '<div class="rejilla">' + ['n_pmdi', 'n_dpi', 'n_smi'].map(campoHCE).join('') + '</div>',
          'Envases dispensados en farmacia durante ' + ANIO + ', por tipo de dispositivo y con independencia del principio activo. ' +
          'Los pMDI concentran la mayor parte de la huella por su gas propelente.')) +

      seccionFase('seg',
        sub('hce', 'Actividad asistencial', '<div class="rejilla">' + ['n_cons_ap', 'n_cons_neumo', 'n_espiro_control', 'hemograma'].map(campoHCE).join('') + '</div>',
          'Consultas de médico y enfermería relacionadas con la EPOC.') +
        sub('enc', 'Desplazamientos a las consultas', '<div id="bloque-ap"></div><div id="bloque-neumo"></div>' +
          '<div class="guion">«Eso es todo. Muchas gracias por su colaboración.»</div>')) +

      seccionFase('hosp',
        sub('hce', 'Hospitalización', '<div class="rejilla">' + ['n_ingresos', 'dias_ingreso'].map(campoHCE).join('') + '</div>',
          'Las agudizaciones moderadas (sin ingreso) se registran en «Información general» y no suman aquí.')) +

      seccionFase('res', '<div id="res-contenido"></div>') +
      '</form>' +

      '<aside class="lateral"><div class="tarjeta resultado" id="panel-resultado"></div></aside></div>';

    document.getElementById('btn-volver').onclick = function () { irA('pacientes'); };
    document.getElementById('btn-intento').onclick = function () {
      var hoy = new Date().toISOString().slice(0, 10);
      cambiar('n_intentos', HC.num(estado.actual.n_intentos) + 1);
      cambiar('fecha_ultimo_intento', hoy);
      document.getElementById('c-n_intentos').value = estado.actual.n_intentos;
      document.getElementById('c-fecha_ultimo_intento').value = hoy;
      if (estado.actual.n_intentos >= 3 && estado.actual.estado === 'Pendiente') {
        toast('Tercer intento registrado. Si no contesta, marque el estado «No localizable».', '', 6000);
      }
    };
    document.getElementById('fases').onclick = function (e) {
      var b = e.target.closest('button[data-fase]');
      if (b) irFase(b.getAttribute('data-fase'));
    };
    var form = document.getElementById('formulario');
    form.addEventListener('input', alEditar);
    form.addEventListener('change', alEditar);
    form.addEventListener('click', alPulsarSiNo);
    form.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-ir]');
      if (b) irFase(b.getAttribute('data-ir'));
    });

    pintarBloquesEncuesta();
    pintarResultado();
  }

  /** Pestaña «Resultados»: gráfico de barras por fase y tabla de detalle (como la calculadora original). */
  function pintarResultadosFase(p) {
    var cont = document.getElementById('res-contenido');
    if (!cont) return;
    var completo = !!resultado(p), r = HC.calcularParcial(p, estado.F);
    var dxAnio = HC.si(p.diagnosticado_anio);
    var desp = {
      hc_dx: dxAnio ? r.viaje_dx * (1 + HC.num(p.dx_visitas_solo_espiro)) : 0,
      hc_trat: 0,
      hc_seg: HC.num(p.n_cons_ap) * r.viaje_ap + HC.num(p.n_cons_neumo) * r.viaje_neumo,
      hc_hosp: 0
    };
    var filas = FASES.filter(function (f) { return f.r; });
    var max = Math.max.apply(null, filas.map(function (f) { return r[f.r]; }).concat([0]));
    var faltan = camposHCEFaltan(p);
    var agud = HC.esAgudizador(p);

    cont.innerHTML =
      (completo ? '' : '<div class="provisional"><strong>Resultado provisional.</strong> Faltan datos de historia clínica: ' + esc(faltan.join(', ')) +
        '. Los datos que faltan cuentan como 0.</div>') +
      '<div class="res-cabecera"><div class="res-total"><div class="v">' + fmt(r.hc_total) + '</div><div class="u">kg CO₂-eq en ' + ANIO + '</div></div>' +
      '<div class="res-desplaz"><div class="v">' + fmt(r.hc_desplaz) + '</div><div class="u">kg por desplazamientos<br>(' +
      (r.hc_total > 0 ? Math.round(100 * r.hc_desplaz / r.hc_total) : 0) + ' % del total)</div></div></div>' +
      '<div class="sub"><div class="sub-cab"><h4>Huella por fase</h4></div>' +
      '<div class="grafico" role="img" aria-label="Huella por fase en kg CO₂-eq">' + filas.map(function (f) {
        var val = r[f.r], pct = r.hc_total > 0 ? Math.round(100 * val / r.hc_total) : 0;
        var tip = f.n + ': ' + fmt(val, 2) + ' kg CO₂-eq (' + pct + ' %)' + (desp[f.r] ? ', de ellos ' + fmt(desp[f.r], 2) + ' kg por desplazamientos' : '');
        return '<div class="g-fila" title="' + esc(tip) + '"><span class="g-et">' + f.n + '</span>' +
          '<span class="g-pista"><span class="g-barra" style="width:' + (max > 0 ? (100 * val / max).toFixed(1) : 0) + '%"></span></span>' +
          '<span class="g-val">' + fmt(val) + ' kg <span class="nota">' + pct + ' %</span></span></div>';
      }).join('') + '</div></div>' +
      '<div class="sub"><div class="sub-cab"><h4>Detalle</h4></div><table class="datos detalle"><thead><tr><th>Fase</th>' +
      '<th class="num">Actividad asistencial</th><th class="num">Desplazamientos</th><th class="num">Total (kg)</th></tr></thead><tbody>' +
      filas.map(function (f) {
        return '<tr><td>' + f.n + '</td><td class="num">' + fmt(r[f.r] - desp[f.r], 2) + '</td><td class="num">' + fmt(desp[f.r], 2) + '</td><td class="num"><strong>' + fmt(r[f.r], 2) + '</strong></td></tr>';
      }).join('') +
      '<tr class="total"><td>Total</td><td class="num">' + fmt(r.hc_total - r.hc_desplaz, 2) + '</td><td class="num">' + fmt(r.hc_desplaz, 2) + '</td><td class="num">' + fmt(r.hc_total, 2) + '</td></tr>' +
      '</tbody></table></div>' +
      '<div class="sub"><div class="sub-cab"><h4>Perfil del paciente</h4></div><dl class="perfil">' +
      '<dt>Riesgo GesEPOC</dt><dd>' + esc(p.riesgo_gesepoc || '—') + '</dd>' +
      '<dt>Fenotipo</dt><dd>' + esc(p.fenotipo_gesepoc || (p.riesgo_gesepoc === 'Bajo' ? 'No procede (riesgo bajo)' : '—')) + '</dd>' +
      '<dt>Perfil agudizador</dt><dd>' + (agud ? 'Agudizador' : HC.vacio(p.n_exac_moderadas) ? '—' : 'No agudizador') + '</dd>' +
      '<dt>Perfil de inhalador</dt><dd>' + esc(r.perfil_inhalador) + '</dd>' +
      '<dt>Distancia al centro de salud</dt><dd>' + esc(r.tramo_distancia_ap || '—') + '</dd>' +
      '</dl></div>';
  }

  function camposHCEFaltan(p) {
    return HC.CAMPOS_HCE.filter(function (k) { return HC.vacio(p[k]); }).map(function (k) {
      var d = defHCE(k); return d ? d.l : k;
    });
  }

  function campoNum(k, etiqueta, tipo, o) {
    o = o || {};
    var val = estado.actual[k];
    return '<div class="campo" id="w-' + k + '"><label for="c-' + k + '">' + etiqueta + '</label>' +
      '<input id="c-' + k + '" type="text" inputmode="' + (tipo === 'int' ? 'numeric' : 'decimal') + '" data-campo="' + k + '" data-tipo="' + tipo + '"' +
      (o.min !== undefined ? ' data-min="' + o.min + '"' : '') + (o.max !== undefined ? ' data-max="' + o.max + '"' : '') +
      ' value="' + esc(val === null || val === undefined ? '' : String(val).replace('.', ',')) + '">' +
      (o.a ? '<div class="ayuda">' + o.a + '</div>' : '') + '</div>';
  }

  function campoSelect(k, etiqueta, opciones, conVacio) {
    var val = estado.actual[k];
    return '<div class="campo" id="w-' + k + '"><label for="c-' + k + '">' + etiqueta + '</label>' +
      '<select id="c-' + k + '" data-campo="' + k + '" data-tipo="texto">' +
      (conVacio ? '<option value="">— Seleccionar —</option>' : '') +
      opciones.map(function (o) { return '<option' + (val !== null && val !== undefined && String(val) === o ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') +
      '</select></div>';
  }

  function campoSiNo(k, etiqueta, ayuda) {
    var v = estado.actual[k];
    function b(valor, texto) {
      var sel = (valor === null && (v === null || v === undefined)) || v === valor;
      return '<button type="button" data-sino="' + k + '" data-valor="' + valor + '" class="' + (sel ? 'sel' : '') + (valor === null ? ' vacio' : '') + '">' + texto + '</button>';
    }
    return '<div class="campo" id="w-' + k + '"><label>' + etiqueta + '</label><div class="sino">' +
      b(true, 'Sí') + b(false, 'No') + b(null, 'Sin dato') + '</div>' + (ayuda ? '<div class="ayuda">' + ayuda + '</div>' : '') + '</div>';
  }

  // Bloque de desplazamiento reutilizable (A, B y C de la encuesta)
  function bloqueViaje(pref, titulo, preguntas) {
    var p = estado.actual;
    var n = Math.min(3, HC.num(p[pref + '_n_acomp']));
    var html = '<h5>' + titulo + '</h5>' +
      '<div class="guion">' + preguntas[0] + '</div>' +
      '<div class="rejilla">' +
      campoSelect(pref + '_transp', 'Transporte del paciente', HC.TRANSPORTES, true) +
      campoNum(pref + '_km', 'Km paciente (ida + vuelta)', 'dec') +
      '</div><div class="guion">' + preguntas[1] + '</div><div class="rejilla">' +
      campoSelect(pref + '_n_acomp', 'Nº acompañantes por su cuenta', ['0', '1', '2', '3'], true) + '</div>';
    for (var i = 1; i <= n; i++) {
      html += '<div class="acomp"><div class="rejilla"><div class="titulo-ac">Acompañante ' + i + '</div>' +
        campoSelect(pref + '_ac' + i + '_transp', 'Transporte', HC.TRANSPORTES, true) +
        campoNum(pref + '_ac' + i + '_km', 'Km (ida + vuelta)', 'dec') + '</div></div>';
    }
    return html;
  }

  function pintarBloquesEncuesta() {
    var p = estado.actual;
    var dx = document.getElementById('bloque-dx');
    if (HC.si(p.diagnosticado_anio)) {
      dx.innerHTML = '<h5>Bloque A · Diagnóstico (diagnosticado en ' + ANIO + ')</h5>' +
        '<div class="guion">«Cuando le diagnosticaron la EPOC, ¿tuvieron que repetirle la espirometría?»</div>' +
        '<div class="rejilla">' + campoSiNo('dx_espiro_repetida', '¿Se repitió la espirometría?') +
        '</div><div class="guion">«¿Cuántas veces tuvo que acudir únicamente para hacerse la espirometría?»</div><div class="rejilla">' +
        campoNum('dx_visitas_solo_espiro', 'Visitas solo para espirometría', 'int') + '</div>' +
        bloqueViaje('dx', 'Desplazamiento al diagnóstico', [
          '«¿Cómo se desplazó a esas consultas y pruebas? ¿Cuántos kilómetros son, contando ida y vuelta?»',
          '«¿Le acompañó alguien que se desplazara por su cuenta, en otro vehículo o transporte?»']);
    } else {
      dx.innerHTML = '<div class="omitido"><strong>Bloque A · Diagnóstico:</strong> no procede (solo si el diagnóstico fue en ' + ANIO + '). La huella de diagnóstico es 0.</div>';
    }
    document.getElementById('bloque-ap').innerHTML = bloqueViaje('ap', 'Bloque B · Consultas en el centro de salud', [
      '«Habitualmente, ¿cómo acude al centro de salud a las consultas de la EPOC? ¿Cuántos kilómetros son, ida y vuelta?»',
      '«¿Suele acompañarle alguien que se desplace por su cuenta?»']);
    var ne = document.getElementById('bloque-neumo');
    if (HC.num(p.n_cons_neumo) > 0) {
      ne.innerHTML = bloqueViaje('neumo', 'Bloque C · Consultas de Neumología', [
        '«¿Cómo acude al hospital a las consultas de Neumología? ¿Cuántos kilómetros son, ida y vuelta?»',
        '«¿Suele acompañarle alguien que se desplace por su cuenta?»']);
    } else {
      ne.innerHTML = '<div class="omitido"><strong>Bloque C · Neumología:</strong> no procede (no tuvo consultas de Neumología en ' + ANIO + ').</div>';
    }
    pintarRiesgo();
  }

  // Riesgo GesEPOC y, solo en alto riesgo, fenotipo (GesEPOC 2021)
  function pintarRiesgo() {
    var w = document.getElementById('w-riesgo-fenotipo');
    if (!w) return;
    w.innerHTML = campoSelect('riesgo_gesepoc', 'Nivel de riesgo GesEPOC', ['Bajo', 'Alto'], true) +
      (estado.actual.riesgo_gesepoc === 'Alto'
        ? campoSelect('fenotipo_gesepoc', 'Fenotipo GesEPOC', HC.FENOTIPOS, true)
        : '<div class="campo"><label>Fenotipo GesEPOC</label><div class="ayuda" style="padding-top:8px">Solo en pacientes de alto riesgo</div></div>');
  }

  function pintarSugerenciaRiesgo() {
    var s = document.getElementById('sugerencia-riesgo');
    if (!s) return;
    var p = limpiar(estado.actual), c = HC.criteriosAltoRiesgo(p), sug = HC.riesgoSugerido(p);
    var ag = HC.esAgudizador(p) ? ' Es <strong>agudizador</strong> (fenotipo eosinofílico si eosinófilos ≥ 300/mm³).' : '';
    s.innerHTML = c.length
      ? 'Según los datos: riesgo <strong>alto</strong> (' + esc(c.join(', ')) + ').' + ag
      : sug === 'Bajo'
        ? 'Según los datos: riesgo <strong>bajo</strong> (no cumple ningún criterio de alto riesgo).'
        : 'Alto riesgo si FEV₁ post-BD &lt; 50 %, mMRC ≥ 2, ≥ 2 agudizaciones moderadas o ≥ 1 ingreso. ' +
          'Agudizador: ≥ 2 moderadas o ≥ 1 ingreso; eosinofílico si eosinófilos ≥ 300/mm³.';
  }

  // Campos que, al cambiar, muestran u ocultan partes del formulario
  var REPINTAN = { diagnosticado_anio: 1, n_cons_neumo: 1, dx_n_acomp: 1, ap_n_acomp: 1, neumo_n_acomp: 1, riesgo_gesepoc: 1 };

  function alEditar(ev) {
    var el = ev.target, k = el.getAttribute('data-campo');
    if (!k) return;
    var tipo = el.getAttribute('data-tipo'), raw = el.value.trim(), val = null, ok = true;
    if (tipo === 'int' || tipo === 'dec') {
      if (raw !== '') {
        var n = Number(raw.replace(',', '.'));
        ok = !isNaN(n) && n >= 0 && (tipo === 'dec' || Number.isInteger(n));
        var min = el.getAttribute('data-min'), max = el.getAttribute('data-max');
        if (ok && min !== null && n < Number(min)) ok = false;
        if (ok && max !== null && n > Number(max)) ok = false;
        val = ok ? n : null;
      }
      el.parentNode.classList.toggle('invalido', !ok);
    } else {
      val = raw === '' ? null : raw;
      if ((/_n_acomp$/.test(k) || k === 'mmrc') && val !== null) val = Number(val);
    }
    if (ev.type === 'input' && REPINTAN[k]) return;   // repintar solo al confirmar (change)
    cambiar(k, val, !ok);
    if (REPINTAN[k] && ev.type === 'change') { pintarBloquesEncuesta(); }
  }

  function alPulsarSiNo(ev) {
    var b = ev.target.closest('button[data-sino]');
    if (!b) return;
    var k = b.getAttribute('data-sino'), raw = b.getAttribute('data-valor');
    var val = raw === 'true' ? true : raw === 'false' ? false : null;
    cambiar(k, val);
    b.parentNode.querySelectorAll('button').forEach(function (x) { x.classList.toggle('sel', x === b); });
    if (REPINTAN[k]) pintarBloquesEncuesta();
  }

  function cambiar(k, val, invalido) {
    estado.actual[k] = val;
    estado.actual['_inv_' + k] = invalido ? true : undefined;
    estado.sucio = true;
    guardarBorrador();
    pintarResultado();
  }

  function pintarResultado() {
    var p = limpiar(estado.actual), r = resultado(p), av = HC.revisar(p);
    var panel = document.getElementById('panel-resultado');
    if (!panel) return;
    var comp = r ? [['Diagnóstico', r.hc_dx], ['Tratamiento', r.hc_trat], ['Seguimiento', r.hc_seg], ['Ingresos', r.hc_hosp]] : [];
    var invalidos = Object.keys(estado.actual).filter(function (k) { return k.indexOf('_inv_') === 0 && estado.actual[k]; });
    var chip = document.getElementById('chip-estado');
    if (chip) chip.innerHTML = '<span class="chip ' + esc(String(estado.actual.estado).replace(' ', '-')) + '">' + esc(estado.actual.estado) + '</span>';
    panel.innerHTML =
      '<div class="total"><div class="e">Huella de carbono</div><div class="v">' + (r ? fmt(r.hc_total) : '—') + '</div><div class="u">kg CO₂-eq en ' + ANIO + '</div></div>' +
      (r ? '<table>' + comp.map(function (c) {
        var pct = r.hc_total > 0 ? c[1] / r.hc_total : 0;
        return '<tr><td>' + c[0] + '<div class="barra-comp"><div style="width:' + Math.round(pct * 100) + '%"></div></div></td><td class="num">' + fmt(c[1]) + '</td><td class="num nota">' + Math.round(pct * 100) + ' %</td></tr>';
      }).join('') + '<tr><td class="nota">de ello, desplazamientos</td><td class="num nota">' + fmt(r.hc_desplaz) + '</td><td></td></tr></table>'
        : '<p class="nota">La huella se calcula cuando están todos los datos de historia clínica. Vea el resultado provisional en «Resultados».</p>') +
      '<ul class="avisos">' +
      (invalidos.length ? '<li>Hay ' + invalidos.length + ' valor(es) no válido(s) (en rojo).</li>' : '') +
      (av.length ? av.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') : '<li class="bien">Datos completos y coherentes</li>') +
      '</ul>' +
      '<div class="acciones">' +
      '<button class="btn" type="button" id="btn-guardar">Guardar</button>' +
      (estado.actual.estado !== 'Completada' ? '<button class="btn sec" type="button" id="btn-completar">Guardar como Completada</button>' : '') +
      '</div><div class="estado-guardado">' + (estado.sucio ? '● Cambios sin guardar' : 'Guardado · ' + fmtFecha(estado.original.actualizado)) + '</div>';
    document.getElementById('btn-guardar').onclick = function () { guardar(false); };
    var bc = document.getElementById('btn-completar');
    if (bc) bc.onclick = function () { guardar(true); };
    pintarSugerenciaRiesgo();
    pintarFases();
    pintarResultadosFase(p);
  }

  /** Borra los datos de bloques que no proceden, para no guardar información incoherente. */
  function limpiar(p) {
    var c = {};
    for (var k in p) if (k.indexOf('_inv_') !== 0) c[k] = p[k];
    function vaciar(pref, desde) {
      for (var i = desde; i <= 3; i++) { c[pref + '_ac' + i + '_transp'] = null; c[pref + '_ac' + i + '_km'] = null; }
    }
    if (c.diagnosticado_anio !== true) {
      ['dx_espiro_repetida', 'dx_visitas_solo_espiro', 'dx_transp', 'dx_km', 'dx_n_acomp'].forEach(function (k) { c[k] = null; });
      vaciar('dx', 1);
    }
    if (c.n_cons_neumo === 0) {
      ['neumo_transp', 'neumo_km', 'neumo_n_acomp'].forEach(function (k) { c[k] = null; });
      vaciar('neumo', 1);
    }
    HC.BLOQUES.forEach(function (b) { vaciar(b, HC.num(c[b + '_n_acomp']) + 1); });
    if (c.riesgo_gesepoc !== 'Alto') c.fenotipo_gesepoc = null;   // GesEPOC: fenotipo solo en alto riesgo
    return c;
  }

  var CAMPOS_EDITABLES = ['estado', 'n_intentos', 'fecha_ultimo_intento', 'observaciones']
    .concat(CAMPOS_HCE.map(function (c) { return c.k; }))
    .concat(['charlson', 'mmrc', 'fev1_postbd', 'riesgo_gesepoc', 'fenotipo_gesepoc'])
    .concat(['dx_espiro_repetida', 'dx_visitas_solo_espiro'])
    .concat([].concat.apply([], HC.BLOQUES.map(function (b) {
      return [b + '_transp', b + '_km', b + '_n_acomp', b + '_ac1_transp', b + '_ac1_km', b + '_ac2_transp', b + '_ac2_km', b + '_ac3_transp', b + '_ac3_km'];
    })));

  // Detección sencilla de datos identificativos en Observaciones
  function pareceIdentificativo(texto) {
    if (!texto) return null;
    if (/\b\d{8}\s?[A-Za-z]\b/.test(texto) || /\b[XYZxyz]\d{7}[A-Za-z]\b/.test(texto)) return 'un DNI/NIE';
    if (/(\+?34)?\s?[6789](\s?\d){8}\b/.test(texto)) return 'un número de teléfono';
    if (/(^|\s)(calle|c\/|rúa|rua|avda\.?|avenida|plaza|praza|lugar)\s/i.test(texto)) return 'una dirección';
    if (/\b[A-Z]{4}\d{10}\b/.test(texto)) return 'un código de tarjeta sanitaria';
    return null;
  }

  async function guardar(completar) {
    var a = estado.actual;
    if (Object.keys(a).some(function (k) { return k.indexOf('_inv_') === 0 && a[k]; })) {
      return toast('Corrija los valores marcados en rojo antes de guardar.', 'error');
    }
    var ident = pareceIdentificativo(a.observaciones);
    if (ident) return toast('Las observaciones parecen contener ' + ident + '. Elimínelo: no se pueden registrar datos identificativos.', 'error', 8000);

    var p = limpiar(a);
    if (completar) p.estado = 'Completada';
    var r = resultado(p), av = HC.revisar(p);
    if (p.estado === 'Completada' && av.length &&
      !confirm('El paciente se marcará como Completada, pero hay datos por revisar:\n\n· ' + av.join('\n· ') + '\n\n¿Guardar igualmente?')) return;

    var datos = {};
    CAMPOS_EDITABLES.forEach(function (k) { datos[k] = p[k] === undefined ? null : p[k]; });
    ['hc_dx', 'hc_trat', 'hc_seg', 'hc_hosp', 'hc_total', 'hc_desplaz'].forEach(function (k) {
      datos[k] = r ? Math.round(r[k] * 10000) / 10000 : null;
    });
    datos.revision = p.estado !== 'Completada' ? null : av.length ? av.join(' | ') : 'OK';

    var btn = document.getElementById('btn-guardar');
    btn.disabled = true; btn.textContent = 'Guardando…';
    try {
      var guardado = await db.guardar(a.id_paciente, datos, estado.original.actualizado);
      var i = estado.pacientes.findIndex(function (x) { return x.id_paciente === guardado.id_paciente; });
      estado.pacientes[i] = guardado;
      estado.original = guardado;
      estado.actual = JSON.parse(JSON.stringify(guardado));
      estado.sucio = false;
      descartarBorrador(guardado.id_paciente);
      toast('Guardado ' + guardado.id_paciente + (guardado.estado === 'Completada' ? ' · Completada' : ''), 'bien');
      if (completar) { pintarFicha(); } else { pintarResultado(); var sel = document.getElementById('c-estado'); if (sel) sel.value = guardado.estado; }
    } catch (e) {
      if (e.message === 'CONFLICTO') {
        toast('Otra persona ha modificado este paciente mientras lo tenía abierto. Sus cambios siguen en pantalla: anótelos, vuelva al listado, pulse «Actualizar» y ábralo de nuevo.', 'error', 12000);
      } else manejarError(e);
      btn.disabled = false; btn.textContent = 'Guardar';
    }
  }

  // ------------------------------------------------------------ vista: Resumen
  function pintarResumen() {
    var lista = estado.pacientes, ok = computables(lista);
    var tot = ok.map(function (x) { return x.r.hc_total; });
    var e = HC.estadisticos(tot);
    function media(f) { var v = ok.map(function (x) { return x.r[f]; }); return v.length ? v.reduce(function (s, y) { return s + y; }, 0) / v.length : null; }

    var centros = veAmbos() ? Object.keys(CFG.CENTROS) : [estado.perfil.centro];
    var estados = ['Completada', 'Pendiente', 'No localizable', 'Retirado'];

    var v = document.getElementById('vista');
    v.innerHTML =
      '<p class="nota">Medias en kg CO₂-eq por paciente y año. Solo cuentan los pacientes con estado «Completada» y todos los datos de historia clínica (n = ' + e.n + ').' +
      (veAmbos() ? '' : ' Solo se muestran los datos de su centro.') + '</p>' +
      '<div class="resumen-grid">' +

      tarjetaTabla('Seguimiento de la recogida', ['Estado'].concat(centros, centros.length > 1 ? ['Total'] : []),
        estados.map(function (s) {
          var fila = centros.map(function (c) { return lista.filter(function (p) { return p.centro === c && p.estado === s; }).length; });
          return [s].concat(fila, centros.length > 1 ? [fila.reduce(function (a, b) { return a + b; }, 0)] : []);
        }).concat([['Completadas con datos por revisar'].concat(centros.map(function (c) {
          return lista.filter(function (p) { return p.centro === c && p.estado === 'Completada' && HC.revisar(p).length; }).length;
        }), centros.length > 1 ? [lista.filter(function (p) { return p.estado === 'Completada' && HC.revisar(p).length; }).length] : [])])) +

      tarjetaTabla('Huella por componente', ['Componente', 'Media', '% del total', ''],
        [['Diagnóstico', 'hc_dx'], ['Tratamiento (inhaladores)', 'hc_trat'], ['Seguimiento', 'hc_seg'], ['Hospitalización', 'hc_hosp'], ['· de todo lo anterior, desplazamientos', 'hc_desplaz']].map(function (c) {
          var m = media(c[1]), pct = e.media ? m / e.media : 0;
          return [c[0], fmt(m), e.n ? Math.round(pct * 100) + ' %' : '—', '<span class="barra-h" style="width:' + Math.round(pct * 120) + 'px"></span>'];
        }).concat([['<strong>HC TOTAL</strong>', '<strong>' + fmt(e.media) + '</strong>', e.n ? '100 %' : '—', '']])) +

      tarjetaTabla('Distribución de la huella total', ['Estadístico', 'kg CO₂-eq'], [
        ['Pacientes (n)', e.n], ['Media', fmt(e.media)], ['Desviación típica', fmt(e.de)], ['Mediana', fmt(e.mediana)],
        ['Rango intercuartílico (P25–P75)', e.n ? fmt(e.p25) + ' – ' + fmt(e.p75) : '—'], ['Mínimo', fmt(e.min)], ['Máximo', fmt(e.max)]]) +

      tablaGrupo('Por centro', ok, function (x) { return x.p.centro + ' · ' + nombreCentro(x.p.centro); }) +
      tablaGrupo('Por ingreso hospitalario por EPOC (agudización grave)', ok, function (x) { return x.r.ingreso; }, ['Sí', 'No']) +
      tablaGrupo('Por perfil agudizador (GesEPOC: ≥ 2 moderadas o ≥ 1 ingreso)', ok, function (x) {
        return HC.esAgudizador(x.p) ? 'Agudizador' : HC.vacio(x.p.n_exac_moderadas) ? 'Sin dato de moderadas' : 'No agudizador';
      }, ['Agudizador', 'No agudizador']) +
      tablaGrupo('Por perfil de inhalador', ok, function (x) { return x.r.perfil_inhalador; }, ['Solo pMDI', 'pMDI + otros', 'Sin pMDI', 'Sin inhaladores']) +
      tablaGrupo('Por distancia al centro de salud (ida y vuelta)', ok, function (x) { return x.r.tramo_distancia_ap || 'Sin dato'; }, ['Menos de 5 km', 'De 5 a 15 km', 'Más de 15 km']) +
      tablaGrupo('Por nivel de riesgo GesEPOC', ok, function (x) { return x.p.riesgo_gesepoc ? 'Riesgo ' + x.p.riesgo_gesepoc.toLowerCase() : 'Sin dato'; }, ['Riesgo bajo', 'Riesgo alto']) +
      tablaGrupo('Por fenotipo GesEPOC (alto riesgo)', ok.filter(function (x) { return x.p.riesgo_gesepoc === 'Alto'; }),
        function (x) { return x.p.fenotipo_gesepoc || 'Sin dato'; }, HC.FENOTIPOS) +
      tablaGrupo('Por disnea (mMRC)', ok, function (x) { return HC.vacio(x.p.mmrc) ? 'Sin dato' : 'mMRC ' + x.p.mmrc; }, ['mMRC 0', 'mMRC 1', 'mMRC 2', 'mMRC 3', 'mMRC 4']) +
      tablaGrupo('Por índice de Charlson', ok, function (x) {
        return HC.vacio(x.p.charlson) ? 'Sin dato' : x.p.charlson <= 2 ? '1–2 puntos' : x.p.charlson <= 4 ? '3–4 puntos' : '≥ 5 puntos';
      }, ['1–2 puntos', '3–4 puntos', '≥ 5 puntos']) +
      '</div>';
  }

  function tarjetaTabla(titulo, cab, filas) {
    return '<div class="tarjeta"><h3>' + titulo + '</h3><table class="datos"><thead><tr>' +
      cab.map(function (c, i) { return '<th' + (i ? ' class="num"' : '') + '>' + esc(c) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + filas.map(function (f) {
        return '<tr>' + f.map(function (c, i) { return '<td' + (i ? ' class="num"' : '') + '>' + c + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function tablaGrupo(titulo, ok, clave, orden) {
    var g = {};
    ok.forEach(function (x) { var k = clave(x); (g[k] = g[k] || []).push(x.r.hc_total); });
    var claves = orden ? orden.filter(function (k) { return g[k]; }).concat(Object.keys(g).filter(function (k) { return orden.indexOf(k) < 0; })) : Object.keys(g).sort();
    var filas = claves.map(function (k) {
      var s = HC.estadisticos(g[k]);
      return [esc(k), s.n, fmt(s.media), fmt(s.mediana)];
    });
    if (!filas.length) filas = [['<span class="nota">Sin pacientes completados todavía</span>', '', '', '']];
    return tarjetaTabla(titulo, ['Grupo', 'n', 'Media', 'Mediana'], filas);
  }

  // ------------------------------------------------------------ vista: Ayuda
  function pintarAyuda() {
    var tr = estado.filasFactores.filter(function (f) { return f.grupo === 'transporte'; });
    var ac = estado.filasFactores.filter(function (f) { return f.grupo === 'actividad'; });
    document.getElementById('vista').innerHTML = '<div class="ayuda-doc">' +
      '<div class="tarjeta"><h3>Cómo se trabaja con cada paciente</h3><ol>' +
      '<li>El médico investigador entrega el listado de pacientes con consentimiento firmado y su código de estudio.</li>' +
      '<li>Abra la ficha del código. Está dividida en fases (Información general, Diagnóstico, Tratamiento, Seguimiento, Ingresos y Resultados); cada pestaña muestra cuántos datos lleva y los kg de esa fase.</li>' +
      '<li>Rellene los datos marcados como <strong>Historia clínica · IANUS</strong> <strong>antes de llamar</strong>.</li>' +
      '<li>Llame y siga el guion: la presentación está en «Información general» y las preguntas marcadas como <strong>Encuesta telefónica</strong>, en Diagnóstico y Seguimiento. Si no contesta, pulse «Registrar intento hoy». Tras 3 intentos sin respuesta, estado «No localizable».</li>' +
      '<li>Al terminar la llamada, pulse «Guardar como Completada». Revise los avisos del panel derecho.</li></ol></div>' +
      '<div class="tarjeta"><h3>Reglas de registro</h3><ul>' +
      '<li>Nunca escriba nombre, NHC, DNI, teléfono ni dirección, tampoco en Observaciones.</li>' +
      '<li>Todo se refiere al año ' + ANIO + ' (1 de enero a 31 de diciembre).</li>' +
      '<li>Kilómetros siempre de ida y vuelta.</li>' +
      '<li>Acompañantes: solo los que viajan por su cuenta (otro coche, otro transporte).</li>' +
      '<li>Si un dato no se conoce, déjelo en blanco («Sin dato»). Ponga 0 solo cuando el valor es realmente 0.</li>' +
      '<li>Autobús y tren se distinguen; «Transporte público (sin especificar)» solo si el paciente no sabe concretar. «Otro»: descríbalo en Observaciones.</li>' +
      '<li>Los inhaladores se clasifican por dispositivo (pMDI, DPI, SMI), con independencia del principio activo. Las consultas cuentan médico y enfermería relacionadas con la EPOC.</li>' +
      '</ul></div>' +
      '<div class="tarjeta"><h3>Cómo se calcula la huella (kg CO₂-eq)</h3><div class="formula">' +
      'Viaje = km paciente × factor transporte + Σ (km acompañante × factor transporte)\n\n' +
      'Diagnóstico (solo si diagnosticado en ' + ANIO + ') = 2,3 + viaje dx + 0,1652 × nº espirometrías dx\n                                     + visitas solo espirometría × (2,3 + viaje dx)\n' +
      'Tratamiento   = 17,59 × pMDI + 0,684 × DPI + 0,780 × SMI\n' +
      'Seguimiento   = consultas AP × (2,3 + viaje AP) + consultas Neumología × (2,3 + viaje Neumo)\n                + 0,1652 × espirometrías de control + 0,116 × analítica\n' +
      'Hospitalización = 117 × días de ingreso\n' +
      'TOTAL = Diagnóstico + Tratamiento + Seguimiento + Hospitalización</div>' +
      '<p class="nota">Supuestos: las espirometrías de control se hacen en una consulta ya contada; la analítica se imputa una vez al seguimiento; las visitas solo para espirometría usan el transporte del diagnóstico; el factor de 2,3 kg por consulta se aplica también a Neumología.</p></div>' +
      '<div class="tarjeta"><h3>Caracterización clínica (GesEPOC 2021)</h3><ul>' +
      '<li><strong>Índice de Charlson:</strong> puntuación total registrada. La EPOC cuenta como enfermedad pulmonar crónica (1 punto).</li>' +
      '<li><strong>Disnea mMRC:</strong> 0 = solo con ejercicio intenso · 1 = al andar deprisa o subir una cuesta · 2 = camina más despacio que otros de su edad o tiene que pararse · 3 = se para a los 100 m o tras pocos minutos · 4 = no sale de casa o se ahoga al vestirse.</li>' +
      '<li><strong>FEV₁ post-BD:</strong> en % del teórico, de la espirometría más reciente.</li>' +
      '<li><strong>Riesgo alto</strong> si cumple al menos uno: FEV₁ post-BD &lt; 50 %, disnea mMRC ≥ 2 (con tratamiento), o en el último año ≥ 2 agudizaciones moderadas o ≥ 1 ingreso. Si no, <strong>riesgo bajo</strong>.</li>' +
      '<li><strong>Fenotipo</strong> (solo en alto riesgo): no agudizador; agudizador (≥ 2 agudizaciones moderadas o ≥ 1 ingreso en el último año) eosinofílico si eosinófilos ≥ 300/mm³, o no eosinofílico.</li>' +
      '<li><strong>Agudizaciones moderadas</strong> (sin ingreso): se registran para el análisis, pero <strong>no suman a la huella</strong>, porque sus consultas ya se cuentan en las de AP o Neumología.</li>' +
      '</ul><p class="nota">Con estos datos la aplicación indica el riesgo que corresponde y avisa si la clasificación registrada no cuadra. Los criterios se aplican sobre el año del estudio (' + ANIO + ').</p></div>' +
      tarjetaTabla('Factores de actividad', ['Actividad', 'Valor', 'Unidad', 'Fuente'], ac.map(function (f) {
        return [esc(f.etiqueta), fmt(f.valor, 4), esc(f.unidad), esc(f.fuente || '')];
      })) +
      tarjetaTabla('Factores de transporte', ['Medio', 'kg CO₂-eq/km', 'Fuente'], tr.map(function (f) {
        return [esc(f.clave), fmt(f.valor, 3), esc(f.fuente || '')];
      })) +
      '<p class="nota">Dudas o incidencias: ' + esc(CFG.CONTACTO_SOPORTE) + '.</p></div>';
  }

  // ------------------------------------------------------------ exportación CSV
  var COLUMNAS_CSV = [
    ['id_paciente', 'ID_Paciente'], ['centro', 'Centro_Salud_Codificado'], ['estado', 'Estado'], ['n_intentos', 'Numero_Intentos'],
    ['fecha_ultimo_intento', 'Fecha_Ultimo_Intento'],
    ['edad', 'Edad'], ['edad_diagnostico', 'Edad_Diagnostico_EPOC'], ['diagnosticado_anio', 'Diagnosticado_' + ANIO],
    ['hemograma', 'Realizacion_Hemograma'], ['espiro_diag', 'Espirometria_Realizada'],
    ['n_pmdi', 'Numero_pMDI'], ['n_dpi', 'Numero_DPI'], ['n_smi', 'Numero_SMI'],
    ['n_cons_ap', 'Numero_Consultas_AP'], ['n_cons_neumo', 'Numero_Consultas_Neumologia'], ['n_espiro_control', 'Numero_Espirometrias_Control'],
    ['n_exac_moderadas', 'Numero_Agudizaciones_Moderadas'],
    ['n_ingresos', 'Numero_Ingresos'], ['dias_ingreso', 'Total_Dias_Ingreso'],
    ['charlson', 'Indice_Charlson'], ['mmrc', 'Disnea_mMRC'], ['fev1_postbd', 'FEV1_PostBD_Porcentaje'],
    ['riesgo_gesepoc', 'Riesgo_GesEPOC'], ['fenotipo_gesepoc', 'Fenotipo_GesEPOC'],
    ['dx_espiro_repetida', 'Espirometria_Repetida'], ['dx_visitas_solo_espiro', 'Numero_Consultas_Propias_Espirometria']
  ];
  [['dx', 'Dx'], ['ap', 'AP'], ['neumo', 'Neumo']].forEach(function (b) {
    COLUMNAS_CSV.push([b[0] + '_transp', 'Transporte_' + b[1]], [b[0] + '_km', 'Kms_' + b[1]], [b[0] + '_n_acomp', 'Numero_Acompanantes_' + b[1]]);
    for (var i = 1; i <= 3; i++) COLUMNAS_CSV.push([b[0] + '_ac' + i + '_transp', 'Transporte_Acomp' + i + '_' + b[1]], [b[0] + '_ac' + i + '_km', 'Kms_Acomp' + i + '_' + b[1]]);
  });
  COLUMNAS_CSV.push(['observaciones', 'Observaciones']);
  var COLUMNAS_RESULTADO = [['viaje_dx', 'Viaje_Dx_kg'], ['viaje_ap', 'Viaje_AP_kg'], ['viaje_neumo', 'Viaje_Neumo_kg'],
    ['hc_dx', 'HC_Diagnostico'], ['hc_trat', 'HC_Tratamiento'], ['hc_seg', 'HC_Seguimiento'], ['hc_hosp', 'HC_Hospitalizacion'],
    ['hc_total', 'HC_Total'], ['hc_desplaz', 'HC_Desplazamientos'], ['perfil_inhalador', 'Perfil_Inhalador'], ['ingreso', 'Ingreso_EPOC'],
    ['tramo_distancia_ap', 'Distancia_AP_Tramo']];

  function exportarCSV() {
    var sep = ';';
    function celda(v) {
      if (v === null || v === undefined) return '';
      if (v === true) return 'Sí';
      if (v === false) return 'No';
      if (typeof v === 'number') return String(Math.round(v * 10000) / 10000).replace('.', ',');
      var s = String(v);
      return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    var cab = COLUMNAS_CSV.map(function (c) { return c[1]; }).concat(COLUMNAS_RESULTADO.map(function (c) { return c[1]; }), ['Revision_Datos', 'Ultima_Modificacion']);
    var filas = estado.pacientes.map(function (p) {
      var r = p.estado === 'Completada' ? resultado(p) : null;
      var av = p.estado === 'Completada' ? HC.revisar(p) : [];
      return COLUMNAS_CSV.map(function (c) { return celda(p[c[0]]); })
        .concat(COLUMNAS_RESULTADO.map(function (c) { return r ? celda(r[c[0]]) : ''; }))
        .concat([p.estado === 'Completada' ? celda(av.length ? av.join(' | ') : 'OK') : '', celda(p.actualizado)]).join(sep);
    });
    var csv = '﻿' + [cab.join(sep)].concat(filas).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    var hoy = new Date().toISOString().slice(0, 10);
    a.href = URL.createObjectURL(blob);
    a.download = 'HC_EPOC_' + (veAmbos() ? 'todos' : estado.perfil.centro) + '_' + hoy + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Exportado: ' + estado.pacientes.length + ' pacientes. Guarde el archivo en una ubicación segura.', 'bien', 5000);
  }

  // ------------------------------------------------------------ arranque
  if (db.haySesion()) arrancar(); else pintarLogin();
})();

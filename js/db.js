/*
 * Acceso a datos. Dos implementaciones con la misma interfaz:
 *  - SupabaseDB: API REST de Supabase (Auth + PostgREST) con fetch, sin librerías.
 *  - DemoDB: guarda en localStorage del navegador, para probar sin nube.
 */
(function () {
  'use strict';
  var CFG = window.HC_CONFIG;
  var CLAVE_SESION = 'hc_epoc_sesion';

  // ------------------------------------------------------------------ Supabase
  function SupabaseDB(url, anonKey) {
    // Acepta la URL con o sin «/rest/v1/» al final (la app añade las rutas)
    this.url = url.trim().replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/, '');
    this.key = anonKey;
    this.sesion = JSON.parse(sessionStorage.getItem(CLAVE_SESION) || 'null');
  }

  SupabaseDB.prototype.demo = false;

  SupabaseDB.prototype._guardarSesion = function (s) {
    this.sesion = s ? {
      access_token: s.access_token, refresh_token: s.refresh_token,
      expires_at: Date.now() + (s.expires_in || 3600) * 1000,
      user: { id: s.user.id, email: s.user.email }
    } : null;
    if (this.sesion) sessionStorage.setItem(CLAVE_SESION, JSON.stringify(this.sesion));
    else sessionStorage.removeItem(CLAVE_SESION);
  };

  SupabaseDB.prototype._auth = async function (grant, body) {
    var r;
    try {
      r = await fetch(this.url + '/auth/v1/token?grant_type=' + grant, {
        method: 'POST', headers: { apikey: this.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
    } catch (e) { throw new Error('No hay conexión con el servidor. Compruebe la conexión a internet.'); }
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      var msg = j.error_description || j.msg || j.message || ('Error ' + r.status);
      if (/invalid login|invalid_grant|Invalid login credentials/i.test(msg)) msg = 'Usuario o contraseña incorrectos.';
      throw new Error(msg);
    }
    this._guardarSesion(j);
    return this.sesion;
  };

  SupabaseDB.prototype.entrar = function (email, password) {
    return this._auth('password', { email: email.trim(), password: password });
  };

  SupabaseDB.prototype.salir = async function () {
    var s = this.sesion;
    this._guardarSesion(null);
    if (s) {
      try {
        await fetch(this.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: this.key, Authorization: 'Bearer ' + s.access_token } });
      } catch (e) { /* sin conexión: la sesión local ya está borrada */ }
    }
  };

  SupabaseDB.prototype.haySesion = function () { return !!this.sesion; };

  SupabaseDB.prototype._token = async function () {
    if (!this.sesion) throw new Error('SESION');
    if (this.sesion.expires_at - Date.now() < 60000) {
      try { await this._auth('refresh_token', { refresh_token: this.sesion.refresh_token }); }
      catch (e) { this._guardarSesion(null); throw new Error('SESION'); }
    }
    return this.sesion.access_token;
  };

  SupabaseDB.prototype._rest = async function (metodo, ruta, cuerpo, extraHeaders) {
    var token = await this._token();
    var h = { apikey: this.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
    for (var k in (extraHeaders || {})) h[k] = extraHeaders[k];
    var r;
    try {
      r = await fetch(this.url + '/rest/v1/' + ruta, { method: metodo, headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    } catch (e) { throw new Error('No hay conexión con el servidor. Los cambios NO se han guardado.'); }
    if (r.status === 401) { this._guardarSesion(null); throw new Error('SESION'); }
    var j = await r.json().catch(function () { return null; });
    if (!r.ok) throw new Error((j && (j.message || j.hint)) || ('Error del servidor ' + r.status));
    return j;
  };

  SupabaseDB.prototype.perfil = async function () {
    var filas = await this._rest('GET', 'perfiles?select=*&user_id=eq.' + this.sesion.user.id);
    if (!filas.length) throw new Error('Su usuario no tiene centro asignado. Contacte con ' + CFG.CONTACTO_SOPORTE + '.');
    return filas[0];
  };

  SupabaseDB.prototype.factores = function () {
    return this._rest('GET', 'factores?select=*&order=grupo,orden');
  };

  SupabaseDB.prototype.pacientes = function () {
    return this._rest('GET', 'pacientes?select=*&order=id_paciente');
  };

  /** Guarda con control de concurrencia: falla si otra persona lo modificó después de abrirlo. */
  SupabaseDB.prototype.guardar = async function (id, datos, actualizadoAlAbrir) {
    var filas = await this._rest('PATCH',
      'pacientes?id_paciente=eq.' + encodeURIComponent(id) + '&actualizado=eq.' + encodeURIComponent(actualizadoAlAbrir),
      datos, { Prefer: 'return=representation' });
    if (!filas || !filas.length) {
      throw new Error('CONFLICTO');
    }
    return filas[0];
  };

  /** Da de alta un paciente nuevo. Falla con 'DUPLICADO' si el código ya existe. */
  SupabaseDB.prototype.crear = async function (id, centro) {
    try {
      var filas = await this._rest('POST', 'pacientes', { id_paciente: id, centro: centro }, { Prefer: 'return=representation' });
      return filas[0];
    } catch (e) {
      if (/duplicate key|already exists|23505/i.test(e.message)) throw new Error('DUPLICADO');
      throw e;
    }
  };

  // ------------------------------------------------------------------ Demo
  var CLAVE_DEMO = 'hc_epoc_demo_pacientes';

  function DemoDB() {
    this.sesion = JSON.parse(sessionStorage.getItem(CLAVE_SESION) || 'null');
    if (!localStorage.getItem(CLAVE_DEMO)) this.reiniciar();
  }
  DemoDB.prototype.demo = true;
  DemoDB.prototype.reiniciar = function () {
    // Solo un paciente de ejemplo (fila 5 del Excel); el resto se dan de alta desde la aplicación
    var filas = [{ id_paciente: 'CS01-001', centro: 'CS01', estado: 'Pendiente', actualizado: new Date(0).toISOString() }];
    Object.assign(filas[0], {
      estado: 'Completada', n_intentos: 1, edad: 72, edad_diagnostico: 64, diagnosticado_anio: false,
      hemograma: true, espiro_diag: false, n_pmdi: 6, n_dpi: 12, n_smi: 0, n_cons_ap: 4, n_cons_neumo: 1,
      n_espiro_control: 1, n_ingresos: 1, dias_ingreso: 6,
      n_exac_moderadas: 1, charlson: 3, mmrc: 2, fev1_postbd: 45, riesgo_gesepoc: 'Alto', fenotipo_gesepoc: 'Agudizador no eosinofílico',
      ap_transp: 'Coche particular', ap_km: 6, ap_n_acomp: 0,
      neumo_transp: 'Autobús', neumo_km: 24, neumo_n_acomp: 1, neumo_ac1_transp: 'Coche particular', neumo_ac1_km: 30,
      observaciones: 'Paciente de ejemplo (datos ficticios)'
    });
    localStorage.setItem(CLAVE_DEMO, JSON.stringify(filas));
  };
  DemoDB.prototype.entrar = async function (email) {
    // Por defecto: enfermería de Neumología (ambos centros). «sardoma»/«chapela» = usuario de un solo centro.
    var centro = /cs01|sardoma|sárdoma/i.test(email) ? 'CS01' : /cs02|chapela/i.test(email) ? 'CS02' : 'TODOS';
    var rol = /admin|additum/i.test(email) ? 'admin' : 'enfermeria';
    this.sesion = { user: { id: 'demo', email: email || 'demo@demo' }, centro: centro, rol: rol };
    sessionStorage.setItem(CLAVE_SESION, JSON.stringify(this.sesion));
    return this.sesion;
  };
  DemoDB.prototype.salir = async function () { this.sesion = null; sessionStorage.removeItem(CLAVE_SESION); };
  DemoDB.prototype.haySesion = function () { return !!this.sesion; };
  DemoDB.prototype.perfil = async function () {
    var c = this.sesion.centro;
    return { email: this.sesion.user.email, centro: c, rol: this.sesion.rol || 'enfermeria', nombre: 'Usuario de demostración' };
  };
  DemoDB.prototype.factores = async function () { return FACTORES_DEMO; };
  DemoDB.prototype.pacientes = async function () {
    var c = this.sesion.centro;
    return JSON.parse(localStorage.getItem(CLAVE_DEMO)).filter(function (p) { return c === 'TODOS' || p.centro === c; });
  };
  DemoDB.prototype.guardar = async function (id, datos, actualizadoAlAbrir) {
    var filas = JSON.parse(localStorage.getItem(CLAVE_DEMO));
    var p = filas.find(function (x) { return x.id_paciente === id; });
    if (p.actualizado !== actualizadoAlAbrir) throw new Error('CONFLICTO');
    Object.assign(p, datos, { actualizado: new Date().toISOString(), actualizado_por: this.sesion.user.email });
    localStorage.setItem(CLAVE_DEMO, JSON.stringify(filas));
    return p;
  };
  DemoDB.prototype.crear = async function (id, centro) {
    var filas = JSON.parse(localStorage.getItem(CLAVE_DEMO));
    if (filas.some(function (x) { return x.id_paciente === id; })) throw new Error('DUPLICADO');
    var p = { id_paciente: id, centro: centro, estado: 'Pendiente', actualizado: new Date().toISOString(), actualizado_por: this.sesion.user.email };
    filas.push(p);
    filas.sort(function (a, b) { return a.id_paciente < b.id_paciente ? -1 : 1; });
    localStorage.setItem(CLAVE_DEMO, JSON.stringify(filas));
    return p;
  };

  // Mismos valores que supabase/schema.sql (solo para el modo demostración)
  var FACTORES_DEMO = [
    ['transporte', 'Coche particular', 0.144, 'Clairotte et al.'], ['transporte', 'Taxi/VTC', 0.144, 'Igual que coche'],
    ['transporte', 'Moto/ciclomotor', 0.120, 'Clairotte et al.'], ['transporte', 'Autobús', 0.049, 'IDAE'],
    ['transporte', 'Tren', 0.033, 'IDAE'], ['transporte', 'Transporte público (sin especificar)', 0.049, 'Se asimila a autobús'],
    ['transporte', 'A pie', 0, 'Modo activo'], ['transporte', 'Bicicleta', 0, 'Modo activo'], ['transporte', 'Otro', 0.144, 'Se asimila a coche'],
    ['actividad', 'consulta', 2.3, 'Nicolet et al., 2022', 'Consulta (AP o Neumología)', 'kg CO₂-eq/consulta'],
    ['actividad', 'espirometria', 0.1652, 'Equipo, boquilla y 4 dosis de salbutamol', 'Espirometría con prueba broncodilatadora', 'kg CO₂-eq/prueba'],
    ['actividad', 'analitica', 0.116, 'McAlister et al.', 'Analítica sanguínea / hemograma', 'kg CO₂-eq/analítica'],
    ['actividad', 'pmdi', 17.59, 'De Boer et al.', 'Envase pMDI', 'kg CO₂-eq/envase'],
    ['actividad', 'dpi', 0.684, 'De Boer et al.', 'Envase DPI', 'kg CO₂-eq/envase'],
    ['actividad', 'smi', 0.780, 'Hänsel et al.', 'Envase SMI', 'kg CO₂-eq/envase'],
    ['actividad', 'dia_ingreso', 117, 'Prasad et al., 2021', 'Día de ingreso hospitalario', 'kg CO₂-eq/día']
  ].map(function (r, i) {
    return { grupo: r[0], clave: r[1], valor: r[2], fuente: r[3], etiqueta: r[4] || r[1], unidad: r[5] || 'kg CO₂-eq/km', orden: i };
  });

  window.crearDB = function () {
    return CFG.SUPABASE_URL ? new SupabaseDB(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : new DemoDB();
  };
})();

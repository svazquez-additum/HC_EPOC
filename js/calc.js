/*
 * Motor de cálculo de la huella de carbono (kg CO2-eq) por paciente.
 * Reproduce las fórmulas del protocolo (apartado 9) y de la hoja «Resultados»
 * del libro «Recogida datos HC EPOC Sardoma Chapela.xlsx».
 *
 * Es la ÚNICA implementación del cálculo: la usan el formulario, el listado,
 * el resumen y la exportación. Los factores llegan desde la tabla «factores»
 * de la base de datos (ver supabase/schema.sql).
 */
(function (root) {
  'use strict';

  // Opciones de transporte, en el mismo orden y con el mismo texto que la hoja «Factores».
  var TRANSPORTES = [
    'Coche particular', 'Taxi/VTC', 'Moto/ciclomotor', 'Autobús', 'Tren',
    'Transporte público (sin especificar)', 'A pie', 'Bicicleta', 'Otro'
  ];

  // Campos de historia clínica que deben estar todos rellenos para calcular (columnas E..Q del Excel).
  var CAMPOS_HCE = [
    'edad', 'edad_diagnostico', 'diagnosticado_anio', 'hemograma', 'espiro_diag',
    'n_pmdi', 'n_dpi', 'n_smi', 'n_cons_ap', 'n_cons_neumo', 'n_espiro_control',
    'n_ingresos', 'dias_ingreso'
  ];

  // Prefijos de los tres bloques de desplazamiento.
  var BLOQUES = ['dx', 'ap', 'neumo'];

  function vacio(v) { return v === null || v === undefined || v === ''; }
  function num(v) { var n = Number(v); return vacio(v) || isNaN(n) ? 0 : n; }
  function si(v) { return v === true || v === 'Sí' || v === 'si' || v === 'true'; }

  /** Emisiones (kg) de un desplazamiento de ida y vuelta: paciente + acompañantes que viajan por su cuenta. */
  function viaje(p, bloque, F) {
    var f = F.transporte;
    var total = num(p[bloque + '_km']) * num(f[p[bloque + '_transp']]);
    var nAc = Math.min(3, num(p[bloque + '_n_acomp']));
    for (var i = 1; i <= nAc; i++) {
      total += num(p[bloque + '_ac' + i + '_km']) * num(f[p[bloque + '_ac' + i + '_transp']]);
    }
    return total;
  }

  function hceCompleta(p) {
    for (var i = 0; i < CAMPOS_HCE.length; i++) if (vacio(p[CAMPOS_HCE[i]])) return false;
    return true;
  }

  /**
   * Calcula la huella. Devuelve null si faltan datos de historia clínica
   * (el Excel deja la fila en blanco en ese caso).
   */
  function calcular(p, F) {
    return hceCompleta(p) ? calcularParcial(p, F) : null;
  }

  /** Mismo cálculo sin exigir datos completos (los que faltan cuentan como 0). Solo para mostrar subtotales provisionales. */
  function calcularParcial(p, F) {
    var A = F.actividad;
    var dxAnio = si(p.diagnosticado_anio);

    var eDx = viaje(p, 'dx', F), eAp = viaje(p, 'ap', F), eNeumo = viaje(p, 'neumo', F);

    var nEspiroDx = (si(p.espiro_diag) ? 1 : 0) + (si(p.dx_espiro_repetida) ? 1 : 0);
    var visitasSoloEspiro = num(p.dx_visitas_solo_espiro);

    var hcDx = dxAnio
      ? A.consulta + eDx + A.espirometria * nEspiroDx + visitasSoloEspiro * (A.consulta + eDx)
      : 0;
    var hcTrat = num(p.n_pmdi) * A.pmdi + num(p.n_dpi) * A.dpi + num(p.n_smi) * A.smi;
    var hcSeg = num(p.n_cons_ap) * (A.consulta + eAp)
      + num(p.n_cons_neumo) * (A.consulta + eNeumo)
      + num(p.n_espiro_control) * A.espirometria
      + (si(p.hemograma) ? A.analitica : 0);
    var hcHosp = num(p.dias_ingreso) * A.dia_ingreso;
    var desplaz = (dxAnio ? eDx * (1 + visitasSoloEspiro) : 0)
      + num(p.n_cons_ap) * eAp + num(p.n_cons_neumo) * eNeumo;

    return {
      viaje_dx: eDx, viaje_ap: eAp, viaje_neumo: eNeumo,
      hc_dx: hcDx, hc_trat: hcTrat, hc_seg: hcSeg, hc_hosp: hcHosp,
      hc_total: hcDx + hcTrat + hcSeg + hcHosp,
      hc_desplaz: desplaz,
      perfil_inhalador: perfilInhalador(p),
      ingreso: num(p.n_ingresos) > 0 ? 'Sí' : 'No',
      tramo_distancia_ap: tramoDistancia(p.ap_km)
    };
  }

  function perfilInhalador(p) {
    var pm = num(p.n_pmdi), otros = num(p.n_dpi) + num(p.n_smi);
    if (pm + otros === 0) return 'Sin inhaladores';
    if (pm === 0) return 'Sin pMDI';
    if (otros === 0) return 'Solo pMDI';
    return 'pMDI + otros';
  }

  function tramoDistancia(km) {
    if (vacio(km)) return '';
    km = Number(km);
    if (km < 5) return 'Menos de 5 km';
    if (km <= 15) return 'De 5 a 15 km';
    return 'Más de 15 km';
  }

  /**
   * Revisión de datos. El primer elemento reproduce la columna «Revisión de datos»
   * del Excel; se añaden avisos sobre acompañantes y valores atípicos.
   * Devuelve una lista de textos; vacía = OK.
   */
  function revisar(p) {
    var avisos = [];
    if (!hceCompleta(p)) {
      var faltan = CAMPOS_HCE.filter(function (c) { return vacio(p[c]); });
      avisos.push('Faltan datos de HCE (' + faltan.length + '): no se calcula');
    }
    if (vacio(p.ap_transp) || vacio(p.ap_km)) avisos.push('Falta transporte/km al centro de salud');
    if (num(p.n_cons_neumo) > 0 && (vacio(p.neumo_transp) || vacio(p.neumo_km))) avisos.push('Falta transporte/km a Neumología');
    if (si(p.diagnosticado_anio) && (vacio(p.dx_espiro_repetida) || vacio(p.dx_transp) || vacio(p.dx_km))) avisos.push('Faltan datos de diagnóstico');
    if (num(p.dias_ingreso) < num(p.n_ingresos)) avisos.push('Revisar: menos días que ingresos');

    // Avisos adicionales (no estaban en el Excel)
    BLOQUES.forEach(function (b) {
      var n = num(p[b + '_n_acomp']);
      for (var i = 1; i <= Math.min(3, n); i++) {
        if (vacio(p[b + '_ac' + i + '_transp']) || vacio(p[b + '_ac' + i + '_km'])) {
          avisos.push('Falta transporte/km del acompañante ' + i + ' (' + NOMBRE_BLOQUE[b] + ')');
        }
      }
    });
    if (!vacio(p.edad) && !vacio(p.edad_diagnostico) && num(p.edad_diagnostico) > num(p.edad)) {
      avisos.push('Revisar: edad al diagnóstico mayor que la edad');
    }
    if (num(p.n_ingresos) > 0 && num(p.dias_ingreso) === 0) avisos.push('Revisar: ingresos sin días de estancia');
    if (num(p.dias_ingreso) > 0 && num(p.n_ingresos) === 0) avisos.push('Revisar: días de ingreso sin ingresos');
    ['ap_km', 'neumo_km', 'dx_km'].forEach(function (k) {
      if (num(p[k]) > 200) avisos.push('Revisar: ' + num(p[k]) + ' km en ' + k.replace('_km', '').toUpperCase() + ' (¿ida y vuelta?)');
    });
    return avisos.concat(revisarCaracterizacion(p));
  }

  // ---------------------------------------------------------------- caracterización (GesEPOC 2021)
  var CAMPOS_CARACT = ['n_exac_moderadas', 'charlson', 'mmrc', 'fev1_postbd', 'riesgo_gesepoc'];
  var FENOTIPOS = ['No agudizador', 'Agudizador no eosinofílico', 'Agudizador eosinofílico'];

  /**
   * Agudizador según GesEPOC 2021: ≥ 2 agudizaciones moderadas (sin ingreso) o ≥ 1 ingreso.
   * Las agudizaciones moderadas NO suman a la huella: sus consultas ya están en las de AP/Neumología.
   */
  function esAgudizador(p) {
    return num(p.n_exac_moderadas) >= 2 || num(p.n_ingresos) >= 1;
  }

  /**
   * Criterios de alto riesgo GesEPOC 2021: FEV1 post-BD < 50 %, disnea mMRC ≥ 2,
   * ≥ 2 agudizaciones moderadas o ≥ 1 ingreso.
   */
  function criteriosAltoRiesgo(p) {
    var c = [];
    if (!vacio(p.fev1_postbd) && num(p.fev1_postbd) < 50) c.push('FEV₁ post-BD < 50 %');
    if (!vacio(p.mmrc) && num(p.mmrc) >= 2) c.push('mMRC ≥ 2');
    if (num(p.n_exac_moderadas) >= 2) c.push('≥ 2 agudizaciones moderadas');
    if (num(p.n_ingresos) >= 1) c.push('ingreso por agudización');
    return c;
  }

  /** Sugerencia de riesgo: solo «Bajo» si todos los criterios se conocen y ninguno se cumple. */
  function riesgoSugerido(p) {
    if (criteriosAltoRiesgo(p).length) return 'Alto';
    var conocidos = !vacio(p.fev1_postbd) && !vacio(p.mmrc) && !vacio(p.n_exac_moderadas) && !vacio(p.n_ingresos);
    return conocidos ? 'Bajo' : null;
  }

  function revisarCaracterizacion(p) {
    var avisos = [];
    var faltan = CAMPOS_CARACT.filter(function (c) { return vacio(p[c]); });
    if (p.riesgo_gesepoc === 'Alto' && vacio(p.fenotipo_gesepoc)) faltan.push('fenotipo');
    if (faltan.length) avisos.push('Faltan variables de caracterización (' + faltan.length + ')');
    var crit = criteriosAltoRiesgo(p);
    if (p.riesgo_gesepoc === 'Bajo' && crit.length) {
      avisos.push('Revisar riesgo GesEPOC: «Bajo» pero cumple criterio de alto riesgo (' + crit.join(', ') + ')');
    }
    if (p.riesgo_gesepoc === 'Alto' && !crit.length && riesgoSugerido(p) === 'Bajo') {
      avisos.push('Revisar riesgo GesEPOC: «Alto» sin ningún criterio de alto riesgo en los datos');
    }
    if (p.fenotipo_gesepoc === 'No agudizador' && esAgudizador(p)) {
      avisos.push('Revisar fenotipo: «No agudizador» con ' + (num(p.n_ingresos) >= 1 ? 'ingreso por agudización' : '≥ 2 agudizaciones moderadas'));
    }
    if (p.fenotipo_gesepoc && p.fenotipo_gesepoc !== 'No agudizador' && !vacio(p.n_exac_moderadas) && !vacio(p.n_ingresos) && !esAgudizador(p)) {
      avisos.push('Revisar fenotipo: «' + p.fenotipo_gesepoc + '» con menos de 2 agudizaciones moderadas y sin ingresos');
    }
    if (!vacio(p.charlson) && num(p.charlson) < 1) {
      avisos.push('Revisar Charlson: la EPOC ya suma 1 punto (enfermedad pulmonar crónica)');
    }
    return avisos;
  }

  var NOMBRE_BLOQUE = { dx: 'diagnóstico', ap: 'centro de salud', neumo: 'Neumología' };

  /** Convierte las filas de la tabla «factores» en el objeto que usa calcular(). */
  function factoresDesdeFilas(filas) {
    var F = { transporte: {}, actividad: {} };
    filas.forEach(function (r) { F[r.grupo][r.clave] = Number(r.valor); });
    var faltan = ['consulta', 'espirometria', 'analitica', 'pmdi', 'dpi', 'smi', 'dia_ingreso']
      .filter(function (k) { return !(k in F.actividad); })
      .concat(TRANSPORTES.filter(function (t) { return !(t in F.transporte); }));
    if (faltan.length) throw new Error('Faltan factores en la base de datos: ' + faltan.join(', '));
    return F;
  }

  // Estadísticos para el resumen
  function estadisticos(valores) {
    var v = valores.filter(function (x) { return typeof x === 'number' && !isNaN(x); }).sort(function (a, b) { return a - b; });
    var n = v.length;
    if (!n) return { n: 0 };
    var media = v.reduce(function (s, x) { return s + x; }, 0) / n;
    var de = n > 1 ? Math.sqrt(v.reduce(function (s, x) { return s + (x - media) * (x - media); }, 0) / (n - 1)) : 0;
    return { n: n, media: media, de: de, mediana: cuantil(v, 0.5), p25: cuantil(v, 0.25), p75: cuantil(v, 0.75), min: v[0], max: v[n - 1] };
  }
  // Interpolación lineal, igual que PERCENTIL.INC de Excel
  function cuantil(ordenados, q) {
    var pos = (ordenados.length - 1) * q, i = Math.floor(pos), r = pos - i;
    return i + 1 < ordenados.length ? ordenados[i] + r * (ordenados[i + 1] - ordenados[i]) : ordenados[i];
  }

  var api = {
    TRANSPORTES: TRANSPORTES, CAMPOS_HCE: CAMPOS_HCE, CAMPOS_CARACT: CAMPOS_CARACT, FENOTIPOS: FENOTIPOS,
    criteriosAltoRiesgo: criteriosAltoRiesgo, riesgoSugerido: riesgoSugerido, esAgudizador: esAgudizador, BLOQUES: BLOQUES, NOMBRE_BLOQUE: NOMBRE_BLOQUE,
    calcular: calcular, calcularParcial: calcularParcial, revisar: revisar, viaje: viaje, hceCompleta: hceCompleta,
    factoresDesdeFilas: factoresDesdeFilas, estadisticos: estadisticos, vacio: vacio, num: num, si: si
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

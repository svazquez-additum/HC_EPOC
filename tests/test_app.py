"""Pruebas de la calculadora: motor de cálculo + flujo completo en modo demostración (Edge headless)."""
# Uso: pip install playwright  ·  python tests/test_app.py   (usa el Edge instalado, en modo demostración)
import sys, threading, functools, http.server, socketserver, json, os
from playwright.sync_api import sync_playwright

APP = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("HC_TEST_OUT", os.path.join(os.environ.get("TEMP", "."), "hc_epoc_tests")); os.makedirs(OUT, exist_ok=True)
Handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=APP)
Handler.log_message = lambda *a: None
srv = socketserver.TCPServer(("127.0.0.1", 0), Handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{port}/index.html"

fallos = []
def comprobar(nombre, cond, extra=""):
    print(("OK   " if cond else "FALLO"), nombre, extra)
    if not cond: fallos.append(nombre)

with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge", headless=True)
    ctx = b.new_context(viewport={"width": 1360, "height": 900}, accept_downloads=True)
    page = ctx.new_page()
    # Siempre en modo demostración: se sirve config.js con SUPABASE_URL vacío (nunca toca la base de datos real)
    import re
    cfg_demo = re.sub(r"SUPABASE_URL:\s*'[^']*'", "SUPABASE_URL: ''", open(os.path.join(APP, "js", "config.js"), encoding="utf-8").read())
    page.route("**/js/config.js", lambda route: route.fulfill(status=200, content_type="application/javascript; charset=utf-8", body=cfg_demo))
    errores = []
    page.on("pageerror", lambda e: errores.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(URL)

    # ---------- 1. Motor de cálculo
    r = page.evaluate("""() => {
      const F = HC.factoresDesdeFilas(%s);
      const ej = {edad:72, edad_diagnostico:64, diagnosticado_anio:false, hemograma:true, espiro_diag:false,
        n_pmdi:6, n_dpi:12, n_smi:0, n_cons_ap:4, n_cons_neumo:1, n_espiro_control:1, n_ingresos:1, dias_ingreso:6,
        ap_transp:'Coche particular', ap_km:6, ap_n_acomp:0,
        neumo_transp:'Autobús', neumo_km:24, neumo_n_acomp:1, neumo_ac1_transp:'Coche particular', neumo_ac1_km:30,
        n_exac_moderadas:1, charlson:3, mmrc:2, fev1_postbd:45, riesgo_gesepoc:'Alto', fenotipo_gesepoc:'Agudizador no eosinofílico'};
      // Paciente sin ingresos, buena función: las moderadas deciden riesgo y fenotipo
      const base = Object.assign({}, ej, {n_ingresos:0, dias_ingreso:0, mmrc:1, fev1_postbd:70});
      const mod3NoAg = Object.assign({}, base, {n_exac_moderadas:3, riesgo_gesepoc:'Alto', fenotipo_gesepoc:'No agudizador'});
      const mod3Bajo = Object.assign({}, base, {n_exac_moderadas:3, riesgo_gesepoc:'Bajo', fenotipo_gesepoc:null});
      const mod1Agud = Object.assign({}, base, {n_exac_moderadas:1, riesgo_gesepoc:'Alto', fenotipo_gesepoc:'Agudizador eosinofílico'});
      const mod0 = Object.assign({}, base, {n_exac_moderadas:0}), mod9 = Object.assign({}, base, {n_exac_moderadas:9});
      const sinMod = Object.assign({}, base, {n_exac_moderadas:null});
      const dx = Object.assign({}, ej, {diagnosticado_anio:true, espiro_diag:true, dx_espiro_repetida:true, dx_visitas_solo_espiro:1,
        dx_transp:'Coche particular', dx_km:10, dx_n_acomp:1, dx_ac1_transp:'Autobús', dx_ac1_km:10});
      const incompleto = Object.assign({}, ej, {n_smi:null});
      const bajoIncoherente = Object.assign({}, ej, {riesgo_gesepoc:'Bajo', fenotipo_gesepoc:null});
      const noAgudIngreso = Object.assign({}, ej, {fenotipo_gesepoc:'No agudizador'});
      const sinCaract = Object.assign({}, ej, {charlson:null, riesgo_gesepoc:null});
      return {ej: HC.calcular(ej, F), dx: HC.calcular(dx, F), inc: HC.calcular(incompleto, F),
              rev_ej: HC.revisar(ej), rev_inc: HC.revisar(incompleto),
              rev_bajo: HC.revisar(bajoIncoherente), rev_noag: HC.revisar(noAgudIngreso),
              rev_sin: HC.revisar(sinCaract), calc_sin: HC.calcular(sinCaract, F),
              rev_m3noag: HC.revisar(mod3NoAg), rev_m3bajo: HC.revisar(mod3Bajo), rev_m1agud: HC.revisar(mod1Agud),
              sug_m0: HC.riesgoSugerido(mod0), sug_m9: HC.riesgoSugerido(mod9), sug_sin: HC.riesgoSugerido(sinMod),
              tot_m0: HC.calcular(mod0, F).hc_total, tot_m9: HC.calcular(mod9, F).hc_total, calc_sinmod: HC.calcular(sinMod, F),
              est: HC.estadisticos([1,2,3,4,10])};
    }""" % json.dumps([
        {"grupo": "transporte", "clave": k, "valor": v} for k, v in {
            "Coche particular": .144, "Taxi/VTC": .144, "Moto/ciclomotor": .12, "Autobús": .049, "Tren": .033,
            "Transporte público (sin especificar)": .049, "A pie": 0, "Bicicleta": 0, "Otro": .144}.items()
    ] + [
        {"grupo": "actividad", "clave": k, "valor": v} for k, v in {
            "consulta": 2.3, "espirometria": .1652, "analitica": .116, "pmdi": 17.59, "dpi": .684, "smi": .78, "dia_ingreso": 117}.items()
    ]))
    ej = r["ej"]
    near = lambda a, b: abs(a - b) < 1e-6
    # Valores esperados calculados a mano con las fórmulas del Excel (fila de ejemplo)
    comprobar("Ejemplo Excel · tratamiento 113,748", near(ej["hc_trat"], 6*17.59 + 12*0.684))
    comprobar("Ejemplo Excel · seguimiento 20,7332", near(ej["hc_seg"], 4*(2.3+6*.144) + 1*(2.3+24*.049+30*.144) + .1652 + .116), str(ej["hc_seg"]))
    comprobar("Ejemplo Excel · hospitalización 702", near(ej["hc_hosp"], 702))
    comprobar("Ejemplo Excel · diagnóstico 0 (no dx en el año del estudio)", near(ej["hc_dx"], 0))
    comprobar("Ejemplo Excel · total 836,4812", near(ej["hc_total"], 836.4812), str(ej["hc_total"]))
    comprobar("Ejemplo Excel · desplazamientos 8,952", near(ej["hc_desplaz"], 4*.864 + 5.496), str(ej["hc_desplaz"]))
    comprobar("Ejemplo Excel · perfil pMDI + otros / ingreso Sí / tramo <5 km",
              ej["perfil_inhalador"] == "pMDI + otros" and ej["ingreso"] == "Sí" and ej["tramo_distancia_ap"] == "De 5 a 15 km",
              f'{ej["perfil_inhalador"]} {ej["ingreso"]} {ej["tramo_distancia_ap"]}')
    edx = 10*.144 + 10*.049
    comprobar("Diagnóstico en el año · 2,3+viaje+0,1652×2+1×(2,3+viaje)", near(r["dx"]["hc_dx"], 2.3 + edx + .1652*2 + (2.3 + edx)), str(r["dx"]["hc_dx"]))
    comprobar("Sin datos de HCE completos no se calcula", r["inc"] is None)
    comprobar("Ejemplo sin avisos de revisión", r["rev_ej"] == [], str(r["rev_ej"]))
    comprobar("Incompleto avisa de HCE", any("HCE" in a for a in r["rev_inc"]), str(r["rev_inc"]))
    comprobar("GesEPOC: «Bajo» con mMRC 2 / FEV1 45 / ingreso avisa", any("Bajo" in a and "mMRC" in a and "FEV" in a for a in r["rev_bajo"]), str(r["rev_bajo"]))
    comprobar("GesEPOC: «No agudizador» con ingreso avisa", any("No agudizador" in a for a in r["rev_noag"]), str(r["rev_noag"]))
    comprobar("Faltan variables de caracterización (2) avisa", any("caracterización (2)" in a for a in r["rev_sin"]), str(r["rev_sin"]))
    comprobar("La caracterización no bloquea el cálculo de la huella", r["calc_sin"] is not None and near(r["calc_sin"]["hc_total"], 836.4812))
    comprobar("Moderadas: 0 o 9 agudizaciones dan la misma huella", near(r["tot_m0"], r["tot_m9"]), f'{r["tot_m0"]} vs {r["tot_m9"]}')
    comprobar("Moderadas en blanco no bloquean la huella", r["calc_sinmod"] is not None)
    comprobar("Riesgo sugerido: 0 moderadas → Bajo, 9 → Alto, sin dato → ninguno",
              r["sug_m0"] == "Bajo" and r["sug_m9"] == "Alto" and r["sug_sin"] is None, f'{r["sug_m0"]} {r["sug_m9"]} {r["sug_sin"]}')
    comprobar("«No agudizador» con 3 moderadas avisa", any("No agudizador" in a and "moderadas" in a for a in r["rev_m3noag"]), str(r["rev_m3noag"]))
    comprobar("«Bajo» con 3 moderadas avisa", any("«Bajo»" in a and "moderadas" in a for a in r["rev_m3bajo"]), str(r["rev_m3bajo"]))
    comprobar("«Agudizador» con 1 moderada y sin ingreso avisa (y «Alto» sin criterios)",
              any("menos de 2" in a for a in r["rev_m1agud"]) and any("sin ningún criterio" in a for a in r["rev_m1agud"]), str(r["rev_m1agud"]))
    comprobar("Estadísticos (mediana 3, P25 2, P75 4)", r["est"]["mediana"] == 3 and r["est"]["p25"] == 2 and r["est"]["p75"] == 4)

    # ---------- 2. Flujo en modo demostración (CS01)
    page.fill("#l-email", "enfermeria@cs01.demo")
    page.click("button[type=submit]")
    page.wait_for_selector("#t-pacientes tr")
    filas = page.locator("#t-pacientes tr[data-id]").count()
    comprobar("Sin códigos precargados: solo el paciente de ejemplo", filas == 1, str(filas))
    txt = page.locator("tr[data-id='CS01-001']").inner_text()
    comprobar("Paciente ejemplo muestra 836,5 kg y OK", "836,5" in txt and "OK" in txt, txt.replace("\t", " | "))
    comprobar("Objetivo 100 como referencia", "objetivo 100" in page.locator(".kpis").inner_text())

    def nuevo(codigo=None, centro=None):
        """Da de alta un paciente desde «+ Nuevo paciente». Devuelve el código propuesto."""
        page.click("#btn-nuevo")
        if centro: page.select_option("#n-centro", centro)
        propuesto = page.input_value("#n-codigo")
        if codigo is not None: page.fill("#n-codigo", codigo)
        page.click("#f-nuevo button[type=submit]")
        return propuesto

    # Alta del siguiente paciente: propone CS01-002
    prop = nuevo()
    page.wait_for_selector("#formulario")
    comprobar("Propone el siguiente código libre (CS01-002)", prop == "CS01-002", prop)
    comprobar("Abre la ficha del paciente nuevo", "CS01-002" in page.locator(".cabecera-ficha").inner_text())
    comprobar("Bloque A oculto si no hay diagnóstico 2026", "no procede" in page.locator("#bloque-dx").text_content())
    comprobar("Bloque C oculto sin Neumología", "no procede" in page.locator("#bloque-neumo").text_content())
    comprobar("Ficha dividida en 6 fases", page.locator("nav.fases button[data-fase]").count() == 6)
    comprobar("Abre en «Información general»", page.locator("section.fase.activa").get_attribute("data-panel") == "general")
    comprobar("Solo una fase visible", page.locator("section.fase:visible").count() == 1)

    def rellenar(d):
        for k, v in d.items():
            page.fill(f"#c-{k}", v); page.locator(f"#c-{k}").blur()

    # Fase 1 · Información general
    rellenar({"edad": "70", "edad_diagnostico": "69", "n_exac_moderadas": "0"})
    page.click("button[data-sino='diagnosticado_anio'][data-valor='true']")
    # Caracterización GesEPOC
    page.fill("#c-charlson", "2"); page.locator("#c-charlson").blur()
    page.select_option("#c-mmrc", "2")
    page.fill("#c-fev1_postbd", "62,5"); page.locator("#c-fev1_postbd").blur()
    comprobar("Sugerencia de alto riesgo por mMRC 2", "mMRC ≥ 2" in page.locator("#sugerencia-riesgo").inner_text())
    comprobar("Fenotipo oculto sin riesgo alto", page.locator("#c-fenotipo_gesepoc").count() == 0)
    page.select_option("#c-riesgo_gesepoc", "Alto")
    comprobar("Fenotipo visible con riesgo alto", page.locator("#c-fenotipo_gesepoc").count() == 1)
    page.select_option("#c-fenotipo_gesepoc", "Agudizador eosinofílico")
    page.select_option("#c-mmrc", "1")
    page.select_option("#c-riesgo_gesepoc", "Bajo")
    comprobar("Fenotipo se oculta al pasar a riesgo bajo", page.locator("#c-fenotipo_gesepoc").count() == 0)
    comprobar("Fase general completa", "completa" in (page.locator("button[data-fase='general']").get_attribute("class") or ""))

    # Fase 2 · Diagnóstico (con el botón «Siguiente»)
    page.click("section.fase.activa .nav-fase button[data-ir='dx']")
    comprobar("«Siguiente» lleva a Diagnóstico", page.locator("section.fase.activa").get_attribute("data-panel") == "dx")
    page.click("button[data-sino='espiro_diag'][data-valor='true']")
    comprobar("Bloque A aparece al marcar diagnóstico 2026", page.locator("#c-dx_transp").count() == 1)
    page.click("button[data-sino='dx_espiro_repetida'][data-valor='false']")
    page.fill("#c-dx_visitas_solo_espiro", "0"); page.locator("#c-dx_visitas_solo_espiro").blur()
    page.select_option("#c-dx_transp", "Coche particular"); page.fill("#c-dx_km", "8,5"); page.locator("#c-dx_km").blur()
    page.select_option("#c-dx_n_acomp", "0")
    # Fase 3 · Tratamiento (desde la barra de fases)
    page.click("nav.fases button[data-fase='trat']")
    rellenar({"n_pmdi": "12", "n_dpi": "0", "n_smi": "2"})
    # Fase 4 · Seguimiento
    page.click("nav.fases button[data-fase='seg']")
    rellenar({"n_cons_ap": "3", "n_cons_neumo": "2", "n_espiro_control": "0"})
    page.click("button[data-sino='hemograma'][data-valor='false']")
    comprobar("Bloque C aparece con consultas de Neumología", page.locator("#c-neumo_transp").count() == 1)
    page.select_option("#c-ap_transp", "A pie"); page.fill("#c-ap_km", "1"); page.locator("#c-ap_km").blur()
    page.select_option("#c-ap_n_acomp", "0")
    page.select_option("#c-neumo_transp", "Taxi/VTC"); page.fill("#c-neumo_km", "20"); page.locator("#c-neumo_km").blur()
    page.select_option("#c-neumo_n_acomp", "2")
    comprobar("Aparecen 2 filas de acompañante", page.locator("#c-neumo_ac2_transp").count() == 1 and page.locator("#c-neumo_ac3_transp").count() == 0)
    page.select_option("#c-neumo_ac1_transp", "Tren"); page.fill("#c-neumo_ac1_km", "40"); page.locator("#c-neumo_ac1_km").blur()
    panel = page.locator("#panel-resultado").inner_text()
    comprobar("Aviso por acompañante 2 sin datos", "acompañante 2" in panel, panel.replace("\n", " | "))
    page.select_option("#c-neumo_ac2_transp", "Moto/ciclomotor"); page.fill("#c-neumo_ac2_km", "20"); page.locator("#c-neumo_ac2_km").blur()
    # Fase 5 · Ingresos
    page.click("nav.fases button[data-fase='hosp']")
    rellenar({"n_ingresos": "0", "dias_ingreso": "0"})

    # Esperado
    edx = 8.5*.144; eap = 0; en = 20*.144 + 40*.033 + 20*.12
    esperado = (2.3 + edx + .1652*1) + (12*17.59 + 2*.78) + (3*(2.3+eap) + 2*(2.3+en)) + 0
    panel = page.locator("#panel-resultado").inner_text()
    esperado_txt = f"{esperado:,.1f}".replace(",", "X").replace(".", ",").replace("X", ".")
    comprobar(f"Total en pantalla {esperado_txt}", esperado_txt in panel, panel.split("\n")[0])
    comprobar("Panel sin avisos", "Datos completos y coherentes" in panel, panel.replace("\n", " | "))
    comprobar("Las 6 fases marcadas como completas", page.locator("nav.fases button.completa").count() == 6,
              page.locator("nav.fases").inner_text().replace(chr(10), " "))
    page.click("nav.fases button[data-fase='res']")
    res_txt = page.locator("#res-contenido").inner_text()
    comprobar("Resultados: total y gráfico por fase", esperado_txt in res_txt and page.locator(".g-fila").count() == 4, res_txt[:120])
    page.screenshot(path=os.path.join(OUT, "2b_resultados.png"), full_page=True)
    page.click("nav.fases button[data-fase='general']")

    # Valor inválido
    page.fill("#c-edad", "12"); page.locator("#c-edad").blur()
    comprobar("Edad < 18 marcada como inválida", "invalido" in (page.locator("#w-edad").get_attribute("class") or ""))
    page.fill("#c-edad", "70"); page.locator("#c-edad").blur()

    # Observaciones con DNI bloquea el guardado
    page.fill("#c-observaciones", "DNI 12345678Z"); page.locator("#c-observaciones").blur()
    page.click("#btn-completar")
    page.wait_for_timeout(300)
    comprobar("Bloquea observaciones con DNI", "DNI" in page.locator("#toast").inner_text())
    page.fill("#c-observaciones", "Acude en taxi a Neumología"); page.locator("#c-observaciones").blur()
    page.click("#btn-completar")
    page.wait_for_timeout(400)
    comprobar("Guardado como Completada", "Completada" in page.locator("#toast").inner_text(), page.locator("#toast").inner_text())
    page.screenshot(path=os.path.join(OUT, "2_ficha.png"), full_page=True)

    # Persistencia y limpieza: desmarcar diagnóstico borra el bloque A al guardar
    guardado = page.evaluate("() => JSON.parse(localStorage.getItem('hc_epoc_demo_pacientes')).find(p => p.id_paciente==='CS01-002')")
    comprobar("Persistido en almacenamiento", guardado["estado"] == "Completada" and guardado["dx_km"] == 8.5 and abs(guardado["hc_total"] - esperado) < 1e-3,
              f'{guardado["estado"]} {guardado["dx_km"]} {guardado["hc_total"]}')
    comprobar("Acompañante 3 vacío", guardado.get("neumo_ac3_transp") is None)
    comprobar("Caracterización guardada (Charlson 2, mMRC 1, FEV1 62,5, Bajo, sin fenotipo)",
              guardado["charlson"] == 2 and guardado["mmrc"] == 1 and guardado["fev1_postbd"] == 62.5
              and guardado["riesgo_gesepoc"] == "Bajo" and guardado.get("fenotipo_gesepoc") is None, str({k: guardado.get(k) for k in ["charlson","mmrc","fev1_postbd","riesgo_gesepoc","fenotipo_gesepoc"]}))
    page.click("nav.fases button[data-fase='general']")
    page.click("button[data-sino='diagnosticado_anio'][data-valor='false']")
    page.click("#btn-guardar"); page.wait_for_timeout(400)
    guardado = page.evaluate("() => JSON.parse(localStorage.getItem('hc_epoc_demo_pacientes')).find(p => p.id_paciente==='CS01-002')")
    comprobar("Al quitar diagnóstico 2026 se vacía el bloque A", guardado["dx_km"] is None and guardado["dx_transp"] is None and guardado["hc_dx"] == 0)

    # Listado y resumen
    page.click("#btn-volver")
    page.wait_for_selector("#t-pacientes tr")
    comprobar("Listado: 2 completadas", page.locator(".kpi .v").first.inner_text() == "2")
    page.click("nav.pestanas button[data-vista='resumen']")
    page.wait_for_timeout(200)
    res = page.locator("#vista").inner_text()
    comprobar("Resumen con n = 2", "n = 2" in res)
    page.screenshot(path=os.path.join(OUT, "3_resumen.png"), full_page=True)
    page.click("nav.pestanas button[data-vista='ayuda']")
    page.screenshot(path=os.path.join(OUT, "4_ayuda.png"), full_page=False)

    # Exportación
    page.click("nav.pestanas button[data-vista='pacientes']")
    with page.expect_download() as d:
        page.click("#btn-csv")
    ruta = os.path.join(OUT, "export.csv"); d.value.save_as(ruta)
    lineas = open(ruta, encoding="utf-8-sig").read().splitlines()
    comprobar("CSV: cabecera + 2 pacientes", len(lineas) == 3, str(len(lineas)))
    cab = lineas[0].split(";"); f1 = dict(zip(cab, lineas[1].split(";")))
    comprobar("CSV: HC_Total del ejemplo 836,4812 con coma decimal", f1.get("HC_Total") == "836,4812", f1.get("HC_Total"))

    # Sin límite de pacientes: códigos con huecos, por encima de 100 y de 4 cifras; sin duplicados
    nuevo("CS01-002"); page.wait_for_timeout(200)
    comprobar("No deja duplicar un código", "ya existe" in page.locator("#n-error").inner_text())
    page.click("#n-cancelar")
    nuevo("17"); page.wait_for_selector("#formulario")
    comprobar("«17» se completa como CS01-017", "CS01-017" in page.locator(".cabecera-ficha").inner_text())
    page.click("#btn-volver"); page.wait_for_selector("#t-pacientes tr")
    nuevo("CS01-150"); page.wait_for_selector("#formulario")
    comprobar("Admite pacientes por encima de 100 (CS01-150)", "CS01-150" in page.locator(".cabecera-ficha").inner_text())
    page.click("#btn-volver"); page.wait_for_selector("#t-pacientes tr")
    prop = nuevo("1000"); page.wait_for_selector("#formulario")
    comprobar("Tras CS01-150 propone CS01-151", prop == "CS01-151", prop)
    comprobar("Admite código de 4 cifras (CS01-1000)", "CS01-1000" in page.locator(".cabecera-ficha").inner_text())
    page.click("#btn-volver"); page.wait_for_selector("#t-pacientes tr")
    page.click("#btn-nuevo"); page.fill("#n-codigo", "CS02-001"); page.click("#f-nuevo button[type=submit]"); page.wait_for_timeout(200)
    comprobar("Usuario de CS01 no puede crear pacientes de CS02", "no es del centro" in page.locator("#n-error").inner_text())
    page.click("#n-cancelar")
    comprobar("Listado con 5 pacientes registrados (001, 002, 017, 150, 1000)", page.locator("#t-pacientes tr[data-id]").count() == 5)
    orden = [page.locator("#t-pacientes tr[data-id]").nth(i).get_attribute("data-id") for i in range(5)]
    comprobar("Orden numérico de códigos (150 antes que 1000)", orden == ["CS01-001", "CS01-002", "CS01-017", "CS01-150", "CS01-1000"], str(orden))
    page.screenshot(path=os.path.join(OUT, "1_listado.png"), full_page=False)

    # Conflicto de edición (otra persona guarda mientras está abierto)
    nuevo(); page.wait_for_selector("#formulario")
    idc = page.locator(".cabecera-ficha h2").inner_text()
    page.evaluate("""(id) => { const f = JSON.parse(localStorage.getItem('hc_epoc_demo_pacientes'));
       f.find(p => p.id_paciente===id).actualizado = new Date(Date.now()+5000).toISOString();
       localStorage.setItem('hc_epoc_demo_pacientes', JSON.stringify(f)); }""", idc)
    page.fill("#c-edad", "80"); page.locator("#c-edad").blur()
    page.click("#btn-guardar"); page.wait_for_timeout(300)
    comprobar("Detecta conflicto de edición", "Otra persona" in page.locator("#toast").inner_text())

    # Enfermería de Neumología: ve y edita pacientes de ambos centros
    page.click("#btn-volver"); page.on("dialog", lambda d: None)
    page.click("#btn-salir")
    page.fill("#l-email", "enfermeria@neumologia.demo"); page.click("button[type=submit]")
    page.wait_for_selector("#t-pacientes tr")
    comprobar("Neumología: cabecera indica ambos centros", "Sárdoma y CS Chapela" in page.locator("header").inner_text())
    comprobar("Neumología: objetivo 200 (dos centros)", "objetivo 200" in page.locator(".kpis").inner_text())
    prop = nuevo(centro="CS02"); page.wait_for_selector("#formulario")
    comprobar("Neumología crea el primer paciente de CS02 (CS02-001)", prop == "CS02-001" and "CS02-001" in page.locator(".cabecera-ficha").inner_text(), prop)
    guion = page.locator(".guion").first.inner_text()
    comprobar("Guion: llama Neumología en nombre del CS Chapela", "Neumología" in guion and "Chapela" in guion, guion[:90])
    page.click("#btn-intento"); page.click("#btn-guardar"); page.wait_for_timeout(300)
    comprobar("Neumología guarda CS02-001", "Guardado CS02-001" in page.locator("#toast").inner_text(), page.locator("#toast").inner_text())
    page.click("#btn-volver"); page.wait_for_selector("#t-pacientes tr")
    page.click("tr[data-id='CS01-017']"); page.wait_for_selector("#formulario")
    page.click("#btn-intento"); page.click("#btn-guardar"); page.wait_for_timeout(300)
    comprobar("Neumología guarda CS01-017", "Guardado CS01-017" in page.locator("#toast").inner_text(), page.locator("#toast").inner_text())
    page.click("#btn-volver"); page.wait_for_selector("#t-pacientes tr")
    comprobar("Neumología ve pacientes de ambos centros",
              page.locator("#t-pacientes tr[data-id^='CS01']").count() == 6 and page.locator("#t-pacientes tr[data-id^='CS02']").count() == 1)
    page.select_option("#f-centro", "CS02")
    comprobar("Filtro de centro deja solo CS02", page.locator("#t-pacientes tr[data-id^='CS01']").count() == 0)

    # Usuario de un solo centro
    page.click("#btn-salir")
    page.fill("#l-email", "investigadora@chapela.demo"); page.click("button[type=submit]")
    page.wait_for_selector("#t-pacientes tr")
    comprobar("CS02 solo ve CS02", page.locator("#t-pacientes tr[data-id^='CS01']").count() == 0 and page.locator("#t-pacientes tr[data-id^='CS02']").count() == 1)
    prop = nuevo(); page.wait_for_selector("#formulario")
    comprobar("Usuario de CS02 crea en su centro (CS02-002)", prop == "CS02-002", prop)
    page.click("#btn-volver"); page.wait_for_selector("#t-pacientes tr")

    # Vista móvil/tablet
    page.set_viewport_size({"width": 800, "height": 1000})
    page.click("tr[data-id='CS02-001']"); page.wait_for_selector("#formulario")
    page.screenshot(path=os.path.join(OUT, "5_tablet.png"), full_page=False)

    comprobar("Sin errores de JavaScript", not errores, str(errores))
    b.close()

srv.shutdown()
print("\nRESULTADO:", "TODO OK" if not fallos else f"{len(fallos)} fallos: {fallos}")

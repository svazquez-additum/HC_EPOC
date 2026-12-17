# HC_EPOC · Calculadora de huella de carbono en EPOC

Herramienta web de recogida de datos y cálculo de la huella de carbono anual (kg CO₂-eq por paciente) del proceso asistencial de la EPOC. Se usa en el estudio de los centros de salud de **Sárdoma (CS01)** y **Chapela (CS02)**, del Área Sanitaria de Vigo, sobre el año 2026.

- La enfermería de Neumología registra a cada paciente (historia clínica + encuesta telefónica) desde el navegador.
- Los datos se guardan en una base de datos en la nube (Supabase, región UE). La enfermería de Neumología, que hace la recogida, ve y edita los pacientes de ambos centros; los usuarios de un centro solo ven los suyos.
- La huella se calcula al momento con las fórmulas y los factores del protocolo (apartado 9). Son las mismas que las del libro Excel de recogida.
- Recoge la caracterización clínica del paciente: índice de Charlson, disnea mMRC, FEV₁ post-BD, nivel de riesgo y fenotipo según GesEPOC 2021. Avisa si la clasificación no cuadra con los datos.
- Incluye el resumen del estudio (medias, mediana, RIC, desglose por centro, ingreso, inhalador, distancia, riesgo, fenotipo, mMRC y Charlson) y la exportación a CSV con los nombres de variable del protocolo.

**Documentación**

- [DESPLIEGUE.md](DESPLIEGUE.md): puesta en marcha (Supabase + GitHub Pages), entrega a los centros, protección de datos y cierre.
- [GUIA_ENFERMERIA.md](GUIA_ENFERMERIA.md): guía de uso para el personal de enfermería.

**Probar sin configurar nada:** abra `index.html` con `js/config.js` sin URL de Supabase. La aplicación arranca en modo demostración y guarda los datos solo en el navegador.

La versión anterior (un paciente cada vez, sin base de datos) está en [legacy/](legacy/).

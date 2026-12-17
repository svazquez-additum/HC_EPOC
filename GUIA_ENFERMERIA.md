# Guía rápida · Calculadora de huella de carbono en EPOC

**Dirección:** https://svazquez-additum.github.io/HC_EPOC/
Ábrala en Edge o Chrome. No hay que instalar nada. Guárdela en favoritos.

## Entrar

Escriba su correo y la contraseña que le han dado. Verá los pacientes de los dos centros (Sárdoma y Chapela); con el filtro de centro puede ver solo uno.
La sesión se cierra sola tras 30 minutos sin actividad y al cerrar el navegador.

## Con cada paciente

La ficha del paciente está dividida en **fases**, como pestañas en la parte de arriba. Cada pestaña indica cuántos datos lleva rellenos (p. ej. `3/3`) y los kg de huella de esa fase; cuando la fase está completa aparece un ✓ verde. Puede pasar de una a otra pulsando la pestaña o los botones **«Siguiente →»** y **«← Anterior»** del final. Dentro de cada fase, una etiqueta indica de dónde sale cada dato: **Historia clínica · IANUS** (rellenar antes de llamar) o **Encuesta telefónica** (preguntar al paciente).

| Fase | Qué se registra |
|---|---|
| 1. Información general | Control de la llamada (estado, intentos, observaciones), edad, edad al diagnóstico, si se diagnosticó en 2026 y la **caracterización clínica**: agudizaciones moderadas (sin ingreso; solo se registran, no suman a la huella), índice de Charlson, disnea mMRC, FEV₁ post-BD y riesgo GesEPOC. Si el riesgo es **alto**, aparece además el **fenotipo** (no agudizador, agudizador no eosinofílico o agudizador eosinofílico); debajo se indica si el paciente cumple algún criterio de alto riesgo. También está el guion de presentación de la llamada. Nada de esta fase suma a la huella. |
| 2. Diagnóstico | Espirometría diagnóstica y, solo si se diagnosticó en 2026, las preguntas de la encuesta sobre el diagnóstico y sus desplazamientos. |
| 3. Tratamiento | Envases de inhaladores dispensados en 2026, según el tipo de dispositivo (pMDI, DPI o SMI). |
| 4. Seguimiento | Consultas de AP y Neumología (médico y enfermería relacionadas con la EPOC), espirometrías de control y analítica; después, las preguntas sobre cómo se desplaza a las consultas (Neumología solo si tuvo consultas allí). |
| 5. Ingresos | Nº de ingresos por EPOC (agudizaciones graves) y días totales de ingreso. |
| 6. Resultados | Huella total, gráfico por fase, detalle de actividad y desplazamientos, y perfil del paciente. Si faltan datos, el resultado aparece como **provisional**. |

1. **Antes de llamar.** Busque el código del paciente (p. ej. `CS01-017`) en el listado y ábralo. Si es un paciente nuevo, pulse **«+ Nuevo paciente»**, elija el centro y escriba el código que le dio el médico (la aplicación propone el siguiente libre). No hay número máximo de pacientes. Rellene en cada fase los datos de **Historia clínica · IANUS** del año 2026.
2. **Llame** empezando por el guion de presentación (fase 1) y siga las preguntas de **Encuesta telefónica** de las fases 2 y 4. Aparecen solo las que corresponden a ese paciente.
3. **Si no contesta**, pulse **«+ Registrar intento hoy»** (fase 1) y **Guardar**. Vuelva a llamar otro día y a otra hora. Tras 3 intentos sin respuesta, ponga el estado en **«No localizable»**.
4. **Al terminar la llamada**, pulse **«Guardar como Completada»**.
5. **Revise el panel de la derecha**, que se ve en todas las fases. Muestra la huella calculada y cualquier dato que falte o no cuadre. Si aparece un aviso en rojo, corríjalo o anótelo para consultarlo con el investigador del centro.

## Reglas

- ✗ **Nunca** escriba nombre, NHC, DNI, teléfono ni dirección, tampoco en Observaciones.
- Todo se refiere al año **2026**.
- Kilómetros **siempre de ida y vuelta**. Si el paciente no sabe la distancia, pregúntele desde dónde sale y calcúlela después con un mapa. No anote el lugar.
- **Acompañantes:** solo los que van **por su cuenta** (en otro coche u otro transporte). Quien va en el mismo coche no se anota.
- **Autobús y tren** son opciones distintas. Use «Transporte público (sin especificar)» solo si el paciente no sabe concretar.
- **Si un dato no se sabe**, déjelo vacío («Sin dato»). Ponga **0** solo cuando de verdad es cero.
- Puede guardar a medias y seguir más tarde.

## Si algo falla

- **«Otra persona ha modificado este paciente»:** alguien lo guardó mientras usted lo tenía abierto. Anote sus cambios, vuelva al listado, pulse «Actualizar» y ábralo de nuevo.
- **«No hay conexión»:** los cambios no se han guardado. No cierre la página; vuelva a pulsar Guardar cuando haya conexión.
- **Ha olvidado la contraseña o necesita ayuda:** consulte el contacto que aparece en la pestaña «Ayuda y factores».

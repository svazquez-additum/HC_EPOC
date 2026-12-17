/*
 * Configuración de la aplicación.
 *
 * SUPABASE_URL: Project Settings > Data API > Project URL (https://xxxx.supabase.co).
 * SUPABASE_ANON_KEY: Project Settings > API Keys > «Publishable key» (empieza por sb_publishable_).
 *   Sirve también la clave «anon» antigua (legacy). Es pública por diseño: la protección
 *   de los datos la dan el inicio de sesión y las políticas RLS de supabase/schema.sql.
 * ¡NUNCA pegar aquí la «Secret key» (sb_secret_…) ni la «service_role»!
 *
 * Si SUPABASE_URL está vacío, la aplicación arranca en MODO DEMOSTRACIÓN:
 * los datos se guardan solo en este navegador y no van a ninguna base de datos.
 */
window.HC_CONFIG = {
  SUPABASE_URL: 'https://ssxtyupjkykguqkxnhpv.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_gqWXxLqMK9bMLYqsanJ53w_7hw1mIB-',

  ANIO: 2026,                         // Periodo de análisis del estudio (protocolo, apartado 3)
  OBJETIVO_POR_CENTRO: 100,          // Objetivo del estudio, solo de referencia: NO es un límite
  CENTROS: { CS01: 'CS Sárdoma', CS02: 'CS Chapela' },
  MINUTOS_INACTIVIDAD: 30,            // Cierre de sesión automático (equipos compartidos)
  CONTACTO_SOPORTE: 'svazquez@additum.es'
};

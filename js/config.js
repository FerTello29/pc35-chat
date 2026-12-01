/**
 * Configuración pública del Chat. AQUÍ NO VA NINGUNA CLAVE: el navegador solo conoce la URL del Webhook de n8n.
 * (X-Lab-Key, contraseña MySQL y API Key de OpenAI viven en n8n Credentials / variables cifradas de Lambda.)
 */
export const CONFIG = Object.freeze({
  // Pega la URL de PRODUCCIÓN del Webhook (no la de "Test"): https://TU-INSTANCIA.app.n8n.cloud/webhook/pc35-chat
  WEBHOOK_URL: 'https://184-72-233-123.nip.io/webhook/pc35-chat',

  REQUEST_TIMEOUT_MS: 90_000,   // n8n + OpenAI + Lambda pueden tardar; después se consulta el estado
  POLL_INTERVAL_MS: 3_000,      // consulta de estado tras un timeout (evita duplicar la llamada a OpenAI)
  POLL_MAX_ATTEMPTS: 10,
  MAX_QUESTION: 1000,           // igual que el límite de n8n (Lambda admite 4000)
  DAILY_QUESTION_LIMIT: 40,     // límite ORIENTATIVO por navegador; el límite real está en n8n
  DEFAULT_INTEGRACION: 'nativo',

  // Catálogo estandarizado de la práctica (IDs 1-5 del script 02_datos_prueba.sql)
  TEMAS: Object.freeze([
    { id: 1, clave: 'ia', nombre: 'Inteligencia artificial', icon: 'bi-cpu',
      ejemplos: ['¿Qué diferencia hay entre IA y machine learning?', '¿Qué es un modelo de lenguaje?'] },
    { id: 2, clave: 'redes', nombre: 'Redes', icon: 'bi-hdd-network',
      ejemplos: ['¿Qué es una VPC?', '¿Cómo conecto dos VPC?'] },
    { id: 3, clave: 'programacion', nombre: 'Programación', icon: 'bi-code-slash',
      ejemplos: ['¿Qué es la idempotencia en una API?', '¿Para qué sirve async/await?'] },
    { id: 4, clave: 'bases_datos', nombre: 'Bases de datos', icon: 'bi-database',
      ejemplos: ['¿Qué es un procedimiento almacenado?', '¿Para qué sirve una clave foránea?'] },
    { id: 5, clave: 'iot', nombre: 'Internet de las cosas', icon: 'bi-broadcast-pin',
      ejemplos: ['¿Para qué sirve un sensor ultrasónico?', '¿Qué es MQTT?'] },
  ]),
});

/** ?mock=1 activa un n8n simulado en el navegador SOLO para desarrollo local (no es evidencia de la práctica). */
export const MOCK = new URLSearchParams(location.search).has('mock');

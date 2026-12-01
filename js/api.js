/** Cliente del Webhook n8n. Todas las operaciones del Chat pasan por UNA sola URL (campo "accion"). */
import { CONFIG, MOCK } from './config.js';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    // Reintentable: sin respuesta (red/timeout) o fallo del servidor. 400/401/404/409/429 no se arreglan reintentando igual.
    this.retryable = status === 0 || status >= 500;
    this.ambiguous = status === 0 || status === 502 || status === 504;  // puede haberse guardado igualmente
  }
}

let mockWebhook = null;

async function post(payload, timeoutMs = 30_000) {
  if (MOCK) {
    mockWebhook ??= (await import('./mock-api.js')).mockWebhook;
    return mockWebhook(payload, timeoutMs);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    // Sin mode:'no-cors': n8n responde con CORS para el origen de GitHub Pages (Allowed Origins).
    res = await fetch(CONFIG.WEBHOOK_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: ctrl.signal, cache: 'no-store', credentials: 'omit',
    });
  } catch (err) {
    throw new ApiError(0, err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK',
      err.name === 'AbortError' ? 'El servidor tardó demasiado en responder' : 'No se pudo conectar con el servidor');
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  try { data = await res.json(); } catch { /* cuerpo no JSON */ }
  if (!res.ok || !data || data.ok === false) {
    throw new ApiError(res.status, data?.error?.code || `HTTP_${res.status}`,
      data?.error?.message || `Error ${res.status} del servidor`);
  }
  return data;
}

export const api = {
  crearConversacion: (tema_id, titulo) => post({ accion: 'crear_conversacion', tema_id, titulo }),
  listarConversaciones: () => post({ accion: 'listar_conversaciones' }),
  obtenerMensajes: (conversation_id) => post({ accion: 'obtener_mensajes', conversation_id }),
  consultarEstado: (conversation_id, request_id) => post({ accion: 'consultar_estado', conversation_id, request_id }),
  enviarMensaje: (conversation_id, request_id, pregunta, integracion, reintento = false) =>
    post({ accion: 'enviar_mensaje', conversation_id, request_id, pregunta, integracion, ...(reintento ? { reintento: true } : {}) },
      CONFIG.REQUEST_TIMEOUT_MS),
};

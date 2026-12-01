/** n8n SIMULADO (solo ?mock=1). Mismo contrato que el Webhook real (Anexo C.2.1 / C.2.6). */
import { ApiError } from './api.js';
import { mockDb, sleep, mockError } from './mock-db.js';

const params = new URLSearchParams(location.search);
const LATENCY = Number(params.get('delay') ?? 600);
const DROP = params.has('drop');   // simula timeout DESPUÉS de guardar: prueba la recuperación por consultar_estado
const dropped = new Set();

export async function mockWebhook(p, timeoutMs) {
  await sleep(LATENCY / 2);
  try {
    switch (p.accion) {
      case 'crear_conversacion': return { ok: true, ...mockDb.createConversation(p.tema_id, p.titulo) };
      case 'listar_conversaciones': return { ok: true, items: mockDb.listConversations(), limit: 50, offset: 0 };
      case 'obtener_mensajes': return { ok: true, conversation_id: p.conversation_id, items: mockDb.listMessages(p.conversation_id) };
      case 'consultar_estado': return { ok: true, conversation_id: p.conversation_id, request_id: p.request_id, ...mockDb.status(p.conversation_id, p.request_id) };
      case 'enviar_mensaje': {
        const turno = mockDb.prepare(p.conversation_id, p.request_id, p.pregunta);
        if (turno.saved) return { ok: true, conversation_id: p.conversation_id, request_id: p.request_id, estado: 'completado', respuesta: turno.saved.content, creada_en: turno.saved.created_at, reutilizada: true };
        if (!turno.nuevo && !p.reintento) return { ok: true, conversation_id: p.conversation_id, request_id: p.request_id, estado: 'procesando' };
        await sleep(LATENCY + Math.random() * 900);   // "OpenAI"
        const previa = turno.historial.filter((h) => h.role === 'user').at(-1)?.content;
        const texto = `🧪 [respuesta simulada · mock] Sobre ${turno.tema}: «${p.pregunta}»` +
          (previa ? ` — retomo tu pregunta anterior («${previa.slice(0, 70)}»), que me llegó desde el historial de ESTA conversación (${turno.historial.length} mensajes previos).` : '. Es el primer turno: no hay historial previo.') +
          ` Ruta de IA elegida: ${p.integracion}.`;
        const done = mockDb.complete(p.conversation_id, p.request_id, texto);
        if (DROP && !dropped.has(p.request_id)) { dropped.add(p.request_id); await sleep(300); throw new ApiError(0, 'TIMEOUT', 'El servidor tardó demasiado en responder'); }
        return { ok: true, conversation_id: p.conversation_id, request_id: p.request_id, respuesta: done.respuesta, estado: 'completado', creada_en: done.creada_en };
      }
      default: throw new ApiError(400, 'INVALID_INPUT', 'accion no válida');
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const m = mockError(e);
    throw new ApiError(m.status, m.code, e.message);
  }
}

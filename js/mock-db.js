/**
 * Base de datos SIMULADA en localStorage para desarrollo local (?mock=1). NO sustituye a RDS/n8n/Lambda:
 * solo permite ver las interfaces funcionando sin infraestructura. Las respuestas llevan la marca "[mock]".
 * Chat y Monitor comparten este archivo (copia idéntica); si se sirven desde el mismo origen
 * (p. ej. python3 -m http.server en la raíz del proyecto) el Monitor ve en vivo lo que haces en el Chat.
 */
const KEY = 'pc35.mock.db.v1';
export const MOCK_TEMAS = [
  [1, 'ia', 'Inteligencia artificial'], [2, 'redes', 'Redes'], [3, 'programacion', 'Programación'],
  [4, 'bases_datos', 'Bases de datos'], [5, 'iot', 'Internet de las cosas'],
].map(([id, clave, nombre]) => ({ id, clave, nombre }));

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));
const iso = (d = new Date()) => d.toISOString();
const ago = (min) => iso(new Date(Date.now() - min * 60_000));
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pc35-mock') : null;

function seed() {
  const c1 = '11111111-1111-4111-8111-111111111111', c2 = '22222222-2222-4222-8222-222222222222';
  const m = (id, c, role, content, rid, min) => ({ id, conversacion_id: c, role, content, request_id: rid, estado: 'completado', created_at: ago(min) });
  return {
    convs: [
      { id: c1, tema_id: 2, titulo: 'Conceptos de VPC', estado: 'activa', creada_en: ago(90), actualizada_en: ago(85) },
      { id: c2, tema_id: 5, titulo: 'Sensores para IoT', estado: 'activa', creada_en: ago(45), actualizada_en: ago(40) },
    ],
    msgs: [
      m(1001, c1, 'user', '¿Qué es una VPC?', 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 88),
      m(1002, c1, 'assistant', 'Una VPC es una red virtual privada aislada dentro de AWS.', null, 87),
      m(1003, c1, 'user', '¿Cómo conecto dos de ellas?', 'aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 86),
      m(1004, c1, 'assistant', 'Puedes usar VPC Peering si las redes no tienen CIDR superpuestos.', null, 85),
      m(1005, c2, 'user', '¿Para qué sirve un sensor ultrasónico?', 'bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 43),
      m(1006, c2, 'assistant', 'Permite estimar distancia a un objeto mediante el tiempo de eco.', null, 42),
      m(1007, c2, 'user', '¿Cómo lo aplico a un carro IoT?', 'bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 41),
      m(1008, c2, 'assistant', 'Puedes detener el vehículo cuando la distancia medida sea menor al umbral.', null, 40),
    ],
    events: [
      { id: 9001, conversacion_id: c1, tipo: 'conversation.created', creado_en: ago(90) },
      { id: 9002, conversacion_id: c2, tipo: 'conversation.created', creado_en: ago(45) },
    ],
    completed: {},   // request_id -> { assistantId }
    nextMsg: 1009, nextEvent: 9003,
  };
}
const load = () => { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d?.convs) return d; } catch { /* sin datos */ } return seed(); };
const save = (db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* cuota */ } };
const fail = (status, code, message) => { const e = new Error(message); e.mock = { status, code }; throw e; };
const temaNombre = (id) => MOCK_TEMAS.find((t) => t.id === id)?.nombre ?? '?';

function emit(db, tipo, conversacion_id, message_id) {
  const ev = { id: db.nextEvent++, conversacion_id, tipo, creado_en: iso() };
  db.events.push(ev);
  const wire = { event_id: uuid(), type: tipo, conversation_id: conversacion_id, timestamp: iso(), ...(message_id ? { message_id } : {}) };
  channel?.postMessage(wire);
  return wire;
}

export const mockDb = {
  onEvent(cb) { channel?.addEventListener('message', (e) => cb(e.data)); return !!channel; },
  reset() { localStorage.removeItem(KEY); },

  listConversations() {
    const db = load();
    return [...db.convs].sort((a, b) => b.actualizada_en.localeCompare(a.actualizada_en)).map((c) => ({
      ...c, tema: temaNombre(c.tema_id), total_mensajes: db.msgs.filter((m) => m.conversacion_id === c.id).length }));
  },
  createConversation(tema_id, titulo) {
    const db = load();
    if (!MOCK_TEMAS.some((t) => t.id === tema_id)) fail(400, 'INVALID_TOPIC', 'El tema no existe en el catálogo');
    if (!titulo?.trim()) fail(400, 'INVALID_INPUT', 'titulo es obligatorio');
    const c = { id: uuid(), tema_id, titulo: titulo.trim(), estado: 'activa', creada_en: iso(), actualizada_en: iso() };
    db.convs.push(c); emit(db, 'conversation.created', c.id); save(db);
    return c;
  },
  listMessages(id, limit = 100, offset = 0) {
    const db = load();
    if (!db.convs.some((c) => c.id === id)) fail(404, 'CONVERSATION_NOT_FOUND', 'La conversación no existe o no está activa');
    return db.msgs.filter((m) => m.conversacion_id === id).sort((a, b) => a.id - b.id).slice(offset, offset + limit);
  },
  /** Réplica de sp_pc35_preparar_mensaje: inserta user UNA vez y devuelve historial ANTERIOR completado. */
  prepare(id, rid, pregunta) {
    const db = load();
    const conv = db.convs.find((c) => c.id === id);
    if (!conv) fail(404, 'CONVERSATION_NOT_FOUND', 'La conversación no existe o no está activa');
    let msg = db.msgs.find((m) => m.request_id === rid), nuevo = false;
    if (msg && (msg.conversacion_id !== id || msg.content !== pregunta)) fail(409, 'REQUEST_ID_CONFLICT', 'request_id ya se usó con otra pregunta');
    if (!msg) {
      msg = { id: db.nextMsg++, conversacion_id: id, role: 'user', content: pregunta, request_id: rid, estado: 'recibido', created_at: iso() };
      db.msgs.push(msg); conv.actualizada_en = iso(); nuevo = true; emit(db, 'message.created', id, msg.id); save(db);
    }
    const historial = db.msgs.filter((m) => m.conversacion_id === id && m.id < msg.id && m.estado === 'completado')
      .slice(-10).map((m) => ({ role: m.role, content: m.content }));
    return { msg, nuevo, historial, tema: temaNombre(conv.tema_id), saved: this.saved(db, rid) };
  },
  saved(db, rid) {
    const a = db.completed[rid];
    return a ? db.msgs.find((m) => m.id === a) : null;
  },
  status(id, rid) {
    const db = load();
    const msg = db.msgs.find((m) => m.request_id === rid && m.conversacion_id === id);
    if (!msg) fail(404, 'REQUEST_NOT_FOUND', 'No existe una solicitud con ese request_id');
    const a = this.saved(db, rid);
    return a ? { estado: 'completado', respuesta: a.content, creada_en: a.created_at, message_assistant_id: a.id } : { estado: msg.estado };
  },
  /** Réplica de sp_pc35_completar_mensaje (idempotente). */
  complete(id, rid, respuesta) {
    const db = load();
    const user = db.msgs.find((m) => m.request_id === rid && m.conversacion_id === id);
    if (!user) fail(404, 'REQUEST_NOT_FOUND', 'No existe una solicitud con ese request_id');
    let a = this.saved(db, rid);
    if (!a) {
      a = { id: db.nextMsg++, conversacion_id: id, role: 'assistant', content: respuesta, request_id: null, estado: 'completado', created_at: iso() };
      db.msgs.push(a); user.estado = 'completado'; db.completed[rid] = a.id;
      db.convs.find((c) => c.id === id).actualizada_en = iso();
      emit(db, 'message.completed', id, a.id); save(db);
    }
    return { estado: 'completado', respuesta: a.content, creada_en: a.created_at, message_assistant_id: a.id };
  },

  // --- Monitor
  stats() {
    const db = load(), byDay = {};
    db.msgs.forEach((m) => { const d = m.created_at.slice(0, 10); byDay[d] = (byDay[d] || 0) + 1; });
    return {
      total_conversaciones: db.convs.length, total_mensajes: db.msgs.length, total_temas: MOCK_TEMAS.length,
      actividad_24h: db.events.filter((e) => Date.now() - Date.parse(e.creado_en) < 864e5).length,
      actividad_diaria: Object.entries(byDay).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 30)
        .map(([fecha_utc, total_mensajes]) => ({ fecha_utc, total_mensajes })),
    };
  },
  topics() {
    const db = load();
    return MOCK_TEMAS.map((t) => ({ tema_id: t.id, clave: t.clave, tema: t.nombre, total_conversaciones: db.convs.filter((c) => c.tema_id === t.id).length }));
  },
  monitorConversations({ tema_id, desde, hasta, limit = 10, offset = 0 }) {
    const db = load();
    const p = (v, end) => (v.includes('T') ? Date.parse(v) : Date.parse(v + (end ? 'T23:59:59Z' : 'T00:00:00Z')));
    const lo = desde ? p(desde, false) : -Infinity, hi = hasta ? p(hasta, true) : Infinity;
    return db.convs.filter((c) => (!tema_id || c.tema_id === +tema_id) && Date.parse(c.creada_en) >= lo && Date.parse(c.creada_en) <= hi)
      .sort((a, b) => b.creada_en.localeCompare(a.creada_en)).slice(offset, offset + limit)
      .map((c) => ({ ...c, tema: temaNombre(c.tema_id), total_mensajes: db.msgs.filter((m) => m.conversacion_id === c.id).length }));
  },
};
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const mockError = (e) => (e.mock ? e.mock : { status: 500, code: 'MOCK_ERROR' });

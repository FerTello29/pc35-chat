/** PC35 Chat · Práctica 3.5 · Fernando Rosales Tello (23200171) · TecNM Campus Pachuca
 *  Todas las operaciones llegan al Webhook de n8n (js/api.js). Nunca se llama a Lambda/RDS/OpenAI desde el navegador. */
import { CONFIG, MOCK } from './config.js';
import { api } from './api.js';
import { $, h, toast, uuid, fmtTime, fmtDay, fmtRelative, sameDay } from './ui.js';

const temaDe = (id) => CONFIG.TEMAS.find((t) => t.id === id) ?? { nombre: 'Tema', icon: 'bi-chat', ejemplos: [] };
const S = { convs: [], current: null, entries: [], busy: false, integracion: CONFIG.DEFAULT_INTEGRACION };
const el = {
  list: $('#conv-list'), msgs: $('#messages'), title: $('#chat-title'), meta: $('#chat-meta'), text: $('#composer-text'),
  send: $('#btn-send'), form: $('#composer'), count: $('#char-count'), chip: $('#status-chip'), chipText: $('#status-text'),
  sugg: $('#suggestions'), quota: $('#quota'), welcome: $('#welcome'),
};

// ------------------------------------------------------------------ estado visual
function setStatus(state, text) { el.chip.dataset.state = state; el.chipText.textContent = text; }
function setBusy(busy) { S.busy = busy; syncComposer(); }
function syncComposer() {
  const ok = !!S.current && !S.busy;
  el.text.disabled = !S.current;                       // se puede escribir mientras espera, pero no enviar
  el.send.disabled = !ok || !el.text.value.trim();
}

// ------------------------------------------------------------------ cuota orientativa por navegador
const day = () => new Date().toISOString().slice(0, 10);
function quota() { try { const q = JSON.parse(localStorage.getItem('pc35.quota')); return q?.day === day() ? q : { day: day(), n: 0 }; } catch { return { day: day(), n: 0 }; } }
function bump() { const q = quota(); q.n++; try { localStorage.setItem('pc35.quota', JSON.stringify(q)); } catch { /* sin almacenamiento */ } renderQuota(); }
function renderQuota() { el.quota.textContent = `${quota().n}/${CONFIG.DAILY_QUESTION_LIMIT} preguntas hoy`; }

// ------------------------------------------------------------------ lista de conversaciones
function renderList() {
  el.list.replaceChildren();
  if (!S.convs.length) { el.list.append(h('div', { class: 'conv-empty', text: 'Aún no hay conversaciones. Crea la primera.' })); return; }
  for (const c of S.convs) {
    const t = temaDe(c.tema_id);
    const b = h('button', { type: 'button', class: 'conv', 'aria-current': S.current?.id === c.id ? 'true' : 'false', onclick: () => selectConversation(c.id) },
      h('div', { class: 'conv-title', text: c.titulo }),
      h('div', { class: 'conv-sub' },
        h('span', { class: 'tema-pill' }, h('i', { class: `bi ${t.icon}`, 'aria-hidden': 'true' }), t.nombre),
        h('span', { text: `${c.total_mensajes ?? 0} msj · ${fmtRelative(c.actualizada_en)}` })));
    el.list.append(b);
  }
}
async function loadList(select = false) {
  try {
    const r = await api.listarConversaciones();
    S.convs = r.items ?? [];
    renderList();
    if (select) {
      const last = localStorage.getItem('pc35.lastConv');
      const target = S.convs.find((c) => c.id === last) ?? null;
      if (target) await selectConversation(target.id);
    }
  } catch (e) { showError(e, 'No se pudo cargar la lista de conversaciones'); }
}

// ------------------------------------------------------------------ mensajes
function entryFromServer(m, all) {
  const e = { key: `m${m.id}`, role: m.role, content: m.content, created_at: m.created_at, request_id: m.request_id, status: 'ok' };
  if (m.role === 'user' && m.estado !== 'completado') {   // pregunta guardada pero sin respuesta (se cortó el turno)
    const hasAnswerAfter = all.some((x) => x.role === 'assistant' && x.id > m.id);
    if (!hasAnswerAfter) { e.status = 'unanswered'; e.error = 'Esta pregunta quedó sin respuesta.'; }
  }
  return e;
}

function renderMessages(scroll = true) {
  el.msgs.replaceChildren();
  if (!S.current) { el.msgs.append(el.welcome); return; }
  let prev = null;
  for (const e of S.entries) {
    if (!prev || !sameDay(prev.created_at, e.created_at)) el.msgs.append(h('div', { class: 'day-sep' }, h('span', { text: fmtDay(e.created_at) })));
    el.msgs.append(renderEntry(e)); prev = e;
  }
  if (S.busy) el.msgs.append(typingNode());
  if (!S.entries.length && !S.busy) el.msgs.append(h('div', { class: 'conv-empty', text: 'Conversación vacía. Haz tu primera pregunta o elige una sugerencia.' }));
  renderSuggestions();
  if (scroll) requestAnimationFrame(() => { el.msgs.scrollTop = el.msgs.scrollHeight; });
}

function renderEntry(e) {
  const isUser = e.role === 'user';
  const cls = ['msg', isUser ? 'msg-user' : 'msg-assistant', e.status === 'sending' ? 'is-pending' : '', ['failed', 'unanswered'].includes(e.status) ? 'is-failed' : ''].join(' ');
  const meta = h('div', { class: 'msg-meta' }, h('span', { text: e.status === 'sending' ? 'Enviando…' : fmtTime(e.created_at) }));
  const body = h('div', { class: 'msg-body' }, h('div', { class: 'bubble', text: e.content }), meta);
  if (e.error) {
    const err = h('div', { class: 'msg-error', role: 'alert' }, h('i', { class: 'bi bi-exclamation-circle', 'aria-hidden': 'true' }), h('span', { text: e.error }));
    if (e.retryable !== false) err.append(h('button', { class: 'btn btn-sm btn-outline-danger', type: 'button', text: 'Reintentar', onclick: () => retry(e) }));
    if (e.status === 'failed') err.append(h('button', { class: 'btn btn-sm btn-ghost', type: 'button', text: 'Editar', onclick: () => discard(e, true) }));
    body.append(err);
  }
  return h('div', { class: cls }, h('div', { class: 'avatar', 'aria-hidden': 'true' }, h('i', { class: `bi ${isUser ? 'bi-person-fill' : 'bi-robot'}` })),
    body);
}
const typingNode = () => h('div', { class: 'msg msg-assistant', 'aria-label': 'El asistente está escribiendo' },
  h('div', { class: 'avatar', 'aria-hidden': 'true' }, h('i', { class: 'bi bi-robot' })),
  h('div', { class: 'msg-body' }, h('div', { class: 'bubble typing', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))));

function renderSuggestions() {
  el.sugg.replaceChildren();
  if (!S.current || S.entries.length || S.busy) return;
  for (const q of temaDe(S.current.tema_id).ejemplos ?? [])
    el.sugg.append(h('button', { type: 'button', class: 'chip', text: q, onclick: () => submit(q) }));
}

function renderHeader() {
  const c = S.current;
  if (!c) { el.title.textContent = 'Elige o crea una conversación'; el.meta.replaceChildren(); return; }
  const t = temaDe(c.tema_id);
  el.title.textContent = c.titulo;
  el.meta.replaceChildren(h('span', { class: 'tema-pill' }, h('i', { class: `bi ${t.icon}`, 'aria-hidden': 'true' }), t.nombre),
    h('span', { text: `ID ${c.id.slice(0, 8)}…` }),
    h('span', { text: `· ${S.entries.filter((e) => e.role === 'user').length} preguntas` }));
}

async function selectConversation(id) {
  const c = S.convs.find((x) => x.id === id);
  if (!c) return;
  bootstrap.Offcanvas.getInstance($('#sidebar'))?.hide();
  S.current = c; S.entries = []; localStorage.setItem('pc35.lastConv', id);
  renderList(); renderHeader(); setStatus('busy', 'Cargando historial…'); syncComposer();
  el.msgs.replaceChildren(...Array.from({ length: 3 }, () => h('div', { class: 'skeleton msg-skeleton' })));
  try {
    const r = await api.obtenerMensajes(id);
    if (S.current?.id !== id) return;                   // el usuario cambió de conversación mientras cargaba
    S.entries = (r.items ?? []).map((m, _, all) => entryFromServer(m, all));
    setStatus('idle', 'Listo');
  } catch (e) { setStatus('error', 'Error'); showError(e, 'No se pudo cargar el historial'); }
  renderHeader(); renderMessages(); syncComposer(); el.text.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ envío (idempotente por request_id)
function showError(e, fallback) { toast(e?.message && e.message !== fallback ? `${fallback}: ${e.message}` : fallback); }

async function submit(text) {
  text = (text ?? el.text.value).trim();
  if (!S.current || S.busy || !text) return;
  if (quota().n >= CONFIG.DAILY_QUESTION_LIMIT) { toast('Alcanzaste el límite orientativo de preguntas de hoy en este navegador.', 'warning'); return; }
  const entry = { key: `tmp-${uuid()}`, role: 'user', content: text, created_at: new Date().toISOString(), request_id: uuid(), status: 'sending' };
  S.entries.push(entry); el.text.value = ''; autosize(); bump();
  await run(entry, false);
}

async function retry(e) {
  if (S.busy) return;
  e.status = 'sending'; e.error = null;
  await run(e, true);       // MISMO request_id: el SP evita duplicar la pregunta y n8n reutiliza la respuesta guardada
}

function discard(e, toComposer) {
  S.entries = S.entries.filter((x) => x !== e);
  if (toComposer) { el.text.value = e.content; autosize(); el.text.focus(); }
  renderMessages(); syncComposer();
}

async function run(entry, isRetry) {
  const conv = S.current;
  setBusy(true); setStatus('busy', 'Procesando…'); renderMessages();
  try {
    handleResult(entry, conv, await api.enviarMensaje(conv.id, entry.request_id, entry.content, S.integracion, isRetry));
  } catch (err) {
    if (err.ambiguous || err.code === 'TIMEOUT') {
      setStatus('busy', 'Verificando si se guardó…');
      const done = await pollState(entry, conv);          // evita duplicar la llamada a OpenAI
      if (done) { handleResult(entry, conv, done); return finish(conv); }
    }
    entry.status = 'failed'; entry.retryable = err.retryable !== false && err.status !== 400 && err.status !== 429 ? true : false;
    entry.error = err.code === 'PII_DETECTED' || err.status === 400 || err.status === 429 ? err.message : `${err.message}. Tu pregunta no se perdió.`;
    if (err.status === 409) entry.retryable = false;
    setStatus('error', 'Error');
  }
  finish(conv);
}
function finish(conv) {
  setBusy(false);
  if (S.current?.id === conv.id) { renderHeader(); renderMessages(); if (el.chip.dataset.state !== 'error') setStatus('idle', 'Listo'); }
  loadList();                                              // refresca contadores/orden en la barra lateral
}

function handleResult(entry, conv, r) {
  if (S.current?.id !== conv.id) return;
  if (r.estado === 'completado' && r.respuesta) {
    entry.status = 'ok'; entry.error = null;
    S.entries.push({ key: `a-${entry.request_id}`, role: 'assistant', content: r.respuesta, created_at: r.creada_en ?? new Date().toISOString(), status: 'ok' });
  } else {   // 'procesando' u otro estado intermedio: otra ejecución ya atiende este request_id
    entry.status = 'unanswered'; entry.retryable = true;
    entry.error = 'El servidor sigue procesando esta pregunta.';
  }
}

/** Tras un timeout NO se reenvía a ciegas: se consulta el estado real del request_id (Anexo C.4 regla 6). */
async function pollState(entry, conv) {
  for (let i = 0; i < CONFIG.POLL_MAX_ATTEMPTS; i++) {
    await new Promise((r) => setTimeout(r, CONFIG.POLL_INTERVAL_MS));
    try {
      const r = await api.consultarEstado(conv.id, entry.request_id);
      if (r.estado === 'completado' && r.respuesta) return r;
    } catch (e) { if (e.status === 404) return null; /* nunca se guardó: se puede reintentar */ }
  }
  return null;
}

// ------------------------------------------------------------------ nueva conversación
function initNewModal() {
  const sel = $('#new-tema'), title = $('#new-titulo'), form = $('#new-form'), modalEl = $('#new-modal');
  sel.replaceChildren(...CONFIG.TEMAS.map((t) => h('option', { value: String(t.id), text: t.nombre })));
  let autoTitle = '';
  const suggest = () => { const t = temaDe(Number(sel.value)); if (!title.value || title.value === autoTitle) { autoTitle = `Dudas de ${t.nombre.toLowerCase()}`; title.value = autoTitle; } };
  sel.addEventListener('change', suggest);
  modalEl.addEventListener('show.bs.modal', () => { title.value = ''; autoTitle = ''; suggest(); $('#new-error').textContent = ''; title.classList.remove('is-invalid'); });
  modalEl.addEventListener('shown.bs.modal', () => { title.focus(); title.select(); });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const titulo = title.value.trim();
    title.classList.toggle('is-invalid', !titulo);
    if (!titulo) return;
    const btn = $('#new-submit'); btn.disabled = true;
    try {
      const c = await api.crearConversacion(Number(sel.value), titulo);
      bootstrap.Modal.getInstance(modalEl).hide();
      S.convs.unshift({ id: c.id, tema_id: c.tema_id, titulo: c.titulo, estado: c.estado, actualizada_en: c.creada_en, total_mensajes: 0 });
      await selectConversation(c.id);
      loadList();
    } catch (e) { $('#new-error').textContent = e.message; }
    finally { btn.disabled = false; }
  });
}

// ------------------------------------------------------------------ composer y cabecera
function autosize() { el.text.style.height = 'auto'; el.text.style.height = `${Math.min(el.text.scrollHeight, 144)}px`; }
function initComposer() {
  el.text.addEventListener('input', () => {
    autosize(); const n = el.text.value.length;
    el.count.textContent = `${n} / ${CONFIG.MAX_QUESTION}`; el.count.classList.toggle('is-near', n > CONFIG.MAX_QUESTION * 0.9);
    syncComposer();
  });
  el.text.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); if (!el.send.disabled) submit(); }
  });
  el.form.addEventListener('submit', (ev) => { ev.preventDefault(); submit(); });
  el.text.maxLength = CONFIG.MAX_QUESTION;
}
function initTheme() {
  const btn = $('#theme-toggle'), icon = btn.querySelector('i');
  const paint = () => { icon.className = document.documentElement.dataset.bsTheme === 'dark' ? 'bi bi-sun' : 'bi bi-moon-stars'; };
  btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.bsTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.bsTheme = next; try { localStorage.setItem('pc35.theme', next); } catch { /* ignorar */ }
    paint();
  });
  paint();
}
function initIntegracion() {
  const sel = $('#integracion');
  try { S.integracion = localStorage.getItem('pc35.integracion') || S.integracion; } catch { /* ignorar */ }
  sel.value = S.integracion;
  sel.addEventListener('change', () => { S.integracion = sel.value; try { localStorage.setItem('pc35.integracion', sel.value); } catch { /* ignorar */ } });
}

// ------------------------------------------------------------------ arranque
async function init() {
  initTheme(); initComposer(); initNewModal(); initIntegracion(); renderQuota();
  $('#btn-refresh').addEventListener('click', async () => { await loadList(); if (S.current) selectConversation(S.current.id); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !S.busy) loadList(); });   // conversaciones compartidas
  if (MOCK) {
    $('.demo-banner').append(h('span', { class: 'badge text-bg-dark ms-auto', text: '🧪 MOCK LOCAL · no es evidencia' }));
  } else if (CONFIG.WEBHOOK_URL.includes('REEMPLAZAR')) {
    const a = $('#config-alert'); a.classList.remove('d-none');
    a.textContent = 'Falta configurar js/config.js: pega la URL de PRODUCCIÓN del Webhook de n8n en WEBHOOK_URL. (Para probar la interfaz sin backend abre esta página con ?mock=1).';
    return;
  }
  setStatus('busy', 'Cargando…');
  await loadList(true);
  setStatus('idle', 'Listo'); renderMessages(); syncComposer();
}
init();

/** Utilidades de interfaz: DOM seguro (solo textContent), formato de fechas en hora local, toasts. */
export const $ = (sel, root = document) => root.querySelector(sel);

/** Crea un elemento. Todo texto entra por textContent: jamás se inserta HTML de mensajes externos. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

const timeFmt = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' });
const dateTimeFmt = new Intl.DateTimeFormat('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
// El servidor entrega UTC (sufijo Z); aquí se convierte a la hora local del navegador.
const toDate = (iso) => new Date(iso);
export const sameDay = (a, b) => toDate(a).toDateString() === toDate(b).toDateString();
export const fmtTime = (iso) => (iso ? timeFmt.format(toDate(iso)) : '');
export const fmtDateTime = (iso) => (iso ? dateTimeFmt.format(toDate(iso)) : '');
export const fmtDay = (iso) => dayFmt.format(toDate(iso));
export function fmtRelative(iso) {
  const s = (Date.parse(iso) - Date.now()) / 1000, a = Math.abs(s);
  if (a < 60) return 'ahora';
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  return rtf.format(Math.round(s / 86400), 'day');
}

export function toast(message, kind = 'danger', ms = 6000) {
  const el = h('div', { class: `toast align-items-center text-bg-${kind} border-0`, role: 'alert', 'aria-live': 'assertive', 'aria-atomic': 'true' },
    h('div', { class: 'd-flex' }, h('div', { class: 'toast-body', text: message }),
      h('button', { type: 'button', class: 'btn-close btn-close-white me-2 m-auto', 'data-bs-dismiss': 'toast', 'aria-label': 'Cerrar' })));
  $('#toasts').append(el);
  const t = new bootstrap.Toast(el, { delay: ms });
  el.addEventListener('hidden.bs.toast', () => el.remove());
  t.show();
}

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16)));

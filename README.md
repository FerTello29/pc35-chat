# Chat — Plataforma conversacional (GitHub Pages)

Desarrollador: Fernando Rosales Tello · 23200171 · ITICS · TecNM Campus Pachuca · **Modo DEMO**: no escribas datos personales ni secretos.

Estático puro (HTML + CSS + Bootstrap 5 local + JS ES modules). **Sin claves**: solo conoce la URL del Webhook de n8n.

## Configuración

Edita `js/config.js`: `WEBHOOK_URL` = *Production URL* del Webhook (`https://…/webhook/pc35-chat`). Nada más.

## Publicar

```bash
git init && git add . && git commit -m "Chat 3.5"
git branch -M main && git remote add origin https://github.com/USUARIO/pc35-chat.git && git push -u origin main
```
GitHub → Settings → Pages → *Deploy from branch* `main` / root. Autoriza en n8n (CORS) el origen `https://USUARIO.github.io`.

## Funciones

* Conversaciones por tema (5 temas), historial persistente en RDS, memoria contextual en cada turno.
* `request_id` UUID por pregunta; ante *timeout* **no reenvía**: consulta el estado hasta que la respuesta quede guardada.
* Respuestas del modelo renderizadas como **texto** (sin HTML): XSS inerte. CSP estricta, sin scripts *inline*.
* Tema claro/oscuro, accesible (teclado, `aria-live`), responsive; modal «Acerca de» con datos del desarrollador.

## Modo simulado (solo desarrollo)

```bash
python3 -m http.server 8080      # http://localhost:8080/?mock=1
```
`?mock=1` usa `localStorage`/`BroadcastChannel` y respuestas con el prefijo «🧪 [respuesta simulada · mock]». Parámetros: `drop=1` (simula timeout tras guardar), `delay=ms`. **No es evidencia de la práctica**; las capturas deben hacerse sin `?mock`.

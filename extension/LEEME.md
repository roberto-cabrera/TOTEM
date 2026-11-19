# Extensión TOTEM: bloqueo de webs

Bloquea las webs que elijas mientras haya una sesión de TOTEM en marcha en la versión web (`TOTEM.html`). Funciona en Chrome, Edge, Brave y Opera, es decir, en navegadores basados en Chromium.

## Instalarla

1. Abre `chrome://extensions` (en Edge, `edge://extensions`).
2. Activa **Modo de desarrollador**, arriba a la derecha.
3. Pulsa **Cargar descomprimida** y elige esta carpeta (`totem-extension`).
4. **Si abres TOTEM.html desde tu disco** (con doble clic), entra en **Detalles** de la extensión y activa **Permitir el acceso a las URL de archivo**. Sin esto, la extensión no puede hablar con TOTEM.html.
5. Recarga TOTEM. En Ajustes debe aparecer **Webs bloqueadas**.

## Cómo funciona

- En TOTEM → Ajustes → Webs bloqueadas, eliges las webs (youtube.com, instagram.com…). Se bloquean también sus subdominios.
- Al empezar una sesión, esas webs se tapan con la pantalla de TOTEM, también en las pestañas que ya estaban abiertas.
- **Sin Modo Estricto**: la pantalla ofrece «Abrir igualmente». El tiempo que pases en esa web se descuenta del estudio, y al volver a otra pestaña se bloquea de nuevo.
- **Con Modo Estricto**: solo ofrece «Volver a TOTEM».
- Si desactivas o quitas la extensión durante una sesión, TOTEM lo detecta en ~1 minuto e invalida la sesión.
- Si cierras TOTEM, la extensión libera el bloqueo sola al cabo de unos 3 minutos.

La extensión no lee ni envía el contenido de las webs que visitas. Solo compara el dominio de cada página con tu lista mientras dura la sesión.

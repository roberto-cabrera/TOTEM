# TOTEM — app

Una sola interfaz web (React + Vite) empaquetada dos veces:

- **Android** con Capacitor, más un plugin nativo propio (`FocusGuard`) para el bloqueo. Usa datos de uso y una pantalla superpuesta, sin accesibilidad, para que Play Protect no lo bloquee.
- **Windows** con Electron, más un vigilante de primer plano en PowerShell.

La especificación funcional está en [`../docs/ARQUITECTURA.md`](../docs/ARQUITECTURA.md).

## Qué incluye esta versión

- Cronómetro y temporizadores encadenados, con plantillas: *Pomodoro ruido azul* (25/5 ×4), 45·10·45 y 50+10 ×3.
- Materias y estadísticas por materia (semana, mes, siempre), racha e historial.
- Tótems por horas validadas: Hormiga → Ardilla → Zorro → Lobo → Oso → Ballena → Elefante.
- Reglas de validación del tiempo:
  - Una sesión se invalida si TOTEM se cierra a la fuerza, si se cambia la hora del dispositivo o si se retira el permiso de bloqueo.
  - Sin Modo Estricto, las distracciones se descuentan del tiempo.
  - El cronómetro hace controles de presencia y tiene un límite de 12 h.
  - Las sesiones de menos de un minuto no se guardan.
- Modo Estricto:
  - Con temporizadores no hay forma de cancelar.
  - Con cronómetro, para detener hay que mantener pulsado.
  - En Windows no deja cerrar la ventana.
- Bloqueo de apps:
  - **Android**: datos de uso más una pantalla superpuesta, servicio en primer plano y modo No molestar.
  - **Windows**: minimiza la app bloqueada y devuelve TOTEM al frente.
- Mezclador de sonidos con volumen por sonido:
  - 5 ruidos: Pomodoro ruido azul, rojo profundo, marrón, rosa y blanco.
  - 7 de naturaleza: pájaros, fuego, agua, lluvia, olas, viento y grillos.
  - Importación de sonidos propios (.mp4/.mp3/.m4a) en bucle.
  - Avisos de cambio de bloque y comportamiento del fondo en las pausas.
- Modo invitado: todo se guarda en el dispositivo.
- **Manada** (desactivada en las versiones públicas con `FEATURES.pack` en `src/config.ts`): salas con código, arranque sincronizado y bonus del 15 %. Funciona sobre un broker MQTT público (`src/lib/pack.ts`) y volverá cuando haya servidor propio.
- **Idiomas**: español e inglés, con el botón de idioma en Enfocar y en Ajustes.

No incluye cuentas ni servidor propio: la Manada funciona sin ellos, con los límites que explica `docs/ARQUITECTURA.md` §6.4.

## Sonidos

`public/sounds/*.mp4` son bucles AAC sin corte que se generan por síntesis con `tools/generate_sounds.py`, sin grabaciones de terceros. Para regenerarlos:

```bash
python -I tools/generate_sounds.py public/sounds "<ruta a ffmpeg.exe>"
```

## Desarrollo

```bash
npm install
npm run dev          # interfaz en el navegador (sin bloqueo)
npm run electron     # app de Windows sin empaquetar
```

## Compilar

```bash
npm run dist:win                         # release/TOTEM-Setup-1.0.0.exe y TOTEM-Portable-1.0.0.exe
npm run android:sync                     # copia la web al proyecto Android
cd android && ./gradlew assembleRelease  # APK firmada en android/app/build/outputs/apk/release
```

Para compilar Android hacen falta el JDK 21 y el Android SDK 35. La clave de firma la lee `android/keystore.properties`, que no se versiona.

## Créditos

- Siluetas de animales: [game-icons.net](https://game-icons.net), con licencia CC BY 3.0.
- Iconos de interfaz: Lucide (ISC).

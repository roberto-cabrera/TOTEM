# TOTEM — Arquitectura funcional y técnica

Documento de especificación para la app móvil de estudio TOTEM: pantallas y flujos, reglas de validación del tiempo, modelo de datos, bloqueo en segundo plano, sesiones en Manada y módulo de sonido.

Alcance: solo lógica funcional, mecánicas y arquitectura técnica. Queda fuera cualquier decisión de diseño visual.

---

## 0. Decisiones de base

| Tema | Decisión | Motivo |
|---|---|---|
| Plataformas | iOS 16+ y Android 10+ (API 29) | Son los mínimos de las APIs de bloqueo que se usan (Screen Time en iOS, servicios de accesibilidad y uso en Android). |
| Arquitectura cliente | Núcleo multiplataforma (React Native + Expo con *dev client*) + **módulos nativos** para bloqueo y audio | El bloqueo y el audio continuo dependen de APIs exclusivas de cada SO. Todo lo demás (flujos, estado, niveles, estadísticas) se escribe una sola vez. |
| Fuente de verdad del tiempo | **Registro local de eventos, solo de añadido, con reloj monotónico**. El servidor recalcula y valida. | El estudio debe funcionar sin conexión y el reloj de pared del dispositivo se puede manipular. |
| Backend | Postgres + canal en tiempo real (WebSocket) + funciones de servidor | La Manada necesita sincronización en vivo. El nivel y el multiplicador se calculan en servidor. |
| Unidad de tiempo | Segundos enteros en almacenamiento. Horas con 2 decimales solo en presentación. | Así se evitan errores de redondeo acumulados. |
| Cuenta | **Opcional.** Se puede usar en modo invitado, solo local, y crear una cuenta más tarde sin perder el historial (§3.4). | Se puede empezar a estudiar sin registrarse. La cuenta solo hace falta para la Manada y para tener el nivel verificado. |

---

## 1. Estructura de pantallas y navegación

### 1.1 Mapa de navegación

```mermaid
flowchart TD
    A[Arranque] --> B{¿Primera vez?}
    B -- Sí --> O1{Onboarding: ¿cuenta?}
    O1 -- Crear / iniciar sesión --> O2[Permisos de bloqueo]
    O1 -- Continuar como invitado --> O2
    O2 --> O3[Lista negra inicial]
    O3 --> O4[Primera materia]
    O4 --> H
    B -- No --> R{¿Sesión activa en el registro local?}
    R -- Sí --> S3
    R -- No --> H

    subgraph Pestañas
      H[Inicio / Tótem]
      F[Enfocar]
      M[Manada]
      E[Estadísticas]
      AJ[Ajustes]
    end

    F --> S1[Configurar sesión]
    S1 --> S2[Comprobación previa]
    S2 --> S3[Sesión activa]
    S3 --> S3b[Pausa entre bloques]
    S3b --> S3
    S3 --> S4[Resumen de sesión]
    S4 --> S5{¿Sube de nivel?}
    S5 -- Sí --> S6[Desbloqueo de tótem]
    S5 -- No --> H
    S6 --> H

    M --> MG{¿Invitado?}
    MG -- Sí --> AC[Crear cuenta]
    AC --> M
    MG -- No --> M1
    M1[Crear sala] --> M3[Sala de espera]
    MG -- No --> M2[Unirse con código] --> M3
    M3 --> S2

    AJ --> AJ1[Listas negras]
    AJ --> AJ2[Materias]
    AJ --> AJ3[Sonido]
    AJ --> AJ4[Plantillas de temporizador]
    AJ --> AJ5[Permisos]
    AJ --> AJ6[Cuenta: crear / vincular invitado]
```

### 1.2 Pantallas

| Pantalla | Contenido funcional | Acciones |
|---|---|---|
| **Onboarding: permisos** | Estado de cada permiso necesario (ver §4.2) y si está concedido | Conceder (abre el ajuste del sistema), reintentar. No se puede usar el Modo Estricto sin todos los permisos. |
| **Inicio / Tótem** | Animal actual, horas de progreso acumuladas, horas exactas hasta el siguiente nivel, % del tramo actual, última sesión. En modo invitado se indica que el nivel es «no verificado». | Atajo «Empezar» con la última configuración |
| **Configurar sesión** | Materia (obligatoria, con una «Sin materia» por defecto), modo (Cronómetro / Temporizadores), editor de bloques o plantilla, interruptor de Modo Estricto, lista negra, preset de sonido | Guardar como plantilla, Empezar |
| **Comprobación previa** | Verifica permisos, batería (aviso si < 15 %), que la lista negra no esté vacía y que el audio esté disponible | Corregir / Confirmar. En Manada, la confirmación es el «Listo». |
| **Sesión activa** | Tiempo (progresivo o regresivo), bloque actual y siguiente, minutos efectivos acumulados en la sesión, materia, control del sonido | **Cronómetro:** Detener. **Temporizadores no estrictos:** Saltar pausa, Detener. **Estricto:** sin acciones de cancelación (ver §2.4). |
| **Pausa entre bloques** | Cuenta atrás de la pausa y bloque siguiente | Saltar pausa (solo si no es Estricto) |
| **Resumen de sesión** | Estado final (Completada / Detenida / Invalidada), tiempo efectivo, bonus de Manada si lo hay, desglose por bloques, distracciones (número y tiempo descontado), motivo de invalidación | Volver al inicio |
| **Desbloqueo de tótem** | Animal nuevo, umbral alcanzado, siguiente objetivo | Continuar |
| **Manada (invitado)** | Explica que la Manada requiere cuenta | Crear cuenta (vincula el historial local, §3.4) |
| **Manada: crear** | Configuración pactada (bloques, Estricto obligatorio, materia libre por participante) | Generar código |
| **Manada: unirse** | Campo para el código | Unirse |
| **Sala de espera** | Lista de miembros con su estado (conectado, listo, permisos OK) y la configuración pactada | Listo / Salir. El anfitrión puede iniciar cuando todos estén listos. |
| **Estadísticas** | Horas por materia (día / semana / mes / total), racha de días, sesiones completadas frente a invalidadas, horas reales frente a horas de progreso | Filtrar por materia y rango |
| **Ajustes** | Listas negras, materias (crear, renombrar, archivar), plantillas, sonido, permisos, exportar datos | — |

---

## 2. Sesiones: modos, máquina de estados y validación del tiempo

### 2.1 Modos de medición

**Modo Cronómetro**
- Cuenta progresiva sin límite. El usuario inicia y detiene manualmente.
- Para que el tiempo no se infle con sesiones olvidadas, hay **controles de presencia**: cada 50 min (configurable entre 30 y 90) se pide una confirmación con 5 min de margen. Si no llega, la sesión se cierra automáticamente en el instante del último control superado y queda como `STOPPED`. Es un cierre limpio, no una invalidación.
- Límite duro: 12 h por sesión. Al llegar, se cierra automáticamente.

**Modo Acumulación de Temporizadores**
- Una sesión es una lista ordenada de bloques `{tipo: ESTUDIO | PAUSA, duración}`. Ejemplo: `[E45, P10, E45]`.
- Validaciones del editor: entre 1 y 20 bloques, al menos un bloque de estudio, estudio de 1 a 180 min, pausa de 1 a 60 min, y no puede haber dos pausas seguidas.
- Al terminar un bloque se pasa automáticamente al siguiente.
- **Solo suman los bloques de ESTUDIO.** Las pausas nunca cuentan.

### 2.2 Máquina de estados de la sesión

```mermaid
stateDiagram-v2
    [*] --> ARMED: Empezar (comprobación previa OK)
    ARMED --> RUNNING: bloqueo activado + primer evento START
    RUNNING --> ON_BREAK: fin de bloque de estudio
    ON_BREAK --> RUNNING: fin de pausa / saltar pausa
    RUNNING --> COMPLETED: fin del último bloque
    ON_BREAK --> COMPLETED: el último bloque era una pausa
    RUNNING --> STOPPED: Detener (no estricto) / cierre por presencia / límite 12 h
    ON_BREAK --> STOPPED: Detener (no estricto)
    RUNNING --> INVALIDATED: violación
    ON_BREAK --> INVALIDATED: violación
    ARMED --> CANCELLED: el bloqueo no se pudo activar
    COMPLETED --> [*]
    STOPPED --> [*]
    INVALIDATED --> [*]
    CANCELLED --> [*]
```

`COMPLETED`, `STOPPED`, `INVALIDATED` y `CANCELLED` son estados finales.

### 2.3 Cuánto tiempo computa cada desenlace

| Estado final | Cronómetro | Temporizadores |
|---|---|---|
| `COMPLETED` | — (no aplica) | Suma de todos los bloques de estudio |
| `STOPPED` (detención formal, sin Estricto) | Tiempo transcurrido hasta Detener o hasta el último control de presencia | Bloques de estudio completados + minutos enteros transcurridos del bloque de estudio en curso (se redondea hacia abajo) |
| Descuento por distracciones (sin Estricto, §2.5.1) | Se resta el tiempo de distracción | Se resta del bloque de estudio en que ocurrió |
| `INVALIDATED` | **0** | **0**. Se pierde la sesión entera, incluidos los bloques que ya estaban completados. |
| `CANCELLED` | 0 | 0 |

Las sesiones válidas que duren menos de 60 s se descartan y no se guardan como historial.

### 2.4 Modo Estricto

- En **Temporizadores**: no hay botón de cancelar ni de saltar pausa. La sesión solo termina en `COMPLETED`, o en `INVALIDATED` si se elude el bloqueo.
- En **Cronómetro** (sesión libre): la única salida es **Detener formalmente**. Para que no se pulse por impulso, la acción pide una confirmación en dos pasos: mantener pulsado 3 s y luego confirmar. Hasta entonces, las apps de la lista negra siguen bloqueadas.
- Mientras dura la sesión, la lista negra y la configuración de la sesión no se pueden modificar.

### 2.5 Violaciones (llevan a `INVALIDATED`)

| Código | Detección |
|---|---|
| `V_APP_KILLED` | El proceso o servicio de enfoque murió sin un evento de cierre formal. Al relanzar, se encuentra una sesión `RUNNING` cuyo último latido es antiguo (ver §2.6). |
| `V_BLOCK_BYPASSED` | **Solo en Modo Estricto.** Se abrió una app de la lista negra y permaneció en primer plano más de 3 s (hay margen para toques accidentales; el escudo la cierra antes). Fuera del Modo Estricto, este caso es una *distracción* (§2.5.1), no una violación. |
| `V_PERMISSION_REVOKED` | Durante la sesión se revoca el permiso de Screen Time (iOS) o de accesibilidad o uso (Android). |
| `V_CLOCK_TAMPER` | La deriva entre el reloj monotónico y el de pared supera 120 s entre dos eventos. |
| `V_DEVICE_REBOOT` | Se detecta un reinicio: el contador de arranque cambió o el reloj monotónico retrocede. |

Las demás violaciones (`V_APP_KILLED`, `V_PERMISSION_REVOKED`, `V_CLOCK_TAMPER`, `V_DEVICE_REBOOT`) invalidan la sesión en cualquier modo.

#### 2.5.1 Distracciones fuera del Modo Estricto (solo aviso)

Sin Modo Estricto, abrir una app de la lista negra **no invalida la sesión**. Se gestiona así:

1. El escudo o la superposición de bloqueo aparece igualmente, con dos opciones: **Volver al estudio** (por defecto) o **Abrir igualmente**.
2. Si el usuario elige *Abrir igualmente*, se registra un evento `DISTRACTION_START` y la app se libera de forma temporal.
3. Al volver a TOTEM, o al acabar la ventana de liberación (ver §4.2 y §4.3), se registra `DISTRACTION_END` y la app vuelve a quedar bloqueada.
4. **El tiempo pasado en la app distractora se descuenta** del tiempo efectivo del bloque de estudio en curso. Durante una pausa no se descuenta nada, porque las pausas ya no computan.
5. La sesión sigue su curso normal: puede acabar en `COMPLETED` o en `STOPPED`.
6. En el resumen y en las estadísticas se muestra cuántas distracciones hubo y cuánto tiempo se descontó.

Las sesiones de Manada no se ven afectadas, porque el Modo Estricto es obligatorio en ellas (§6.1).

### 2.6 Algoritmo de validación

1. El cliente escribe un **registro de eventos solo de añadido** en almacenamiento local cifrado. Cada evento contiene `seq`, `tipo`, `t_mono` (ns desde el arranque), `t_wall` (UTC), `boot_id` y `hash = SHA256(hash_prev ‖ evento)`.
2. El servicio en segundo plano escribe un `HEARTBEAT` cada 15 s. Si hay un hueco mayor de 45 s entre latidos sin un evento de pausa del SO justificado, se trata como `V_APP_KILLED`.
3. Al cerrar la sesión, el cliente calcula el tiempo efectivo **solo con `t_mono`** dentro del mismo `boot_id`.
4. El servidor recibe el registro y repite el cálculo. Rechaza la sesión si:
   - la cadena de hashes está rota;
   - el tiempo efectivo de estudio es mayor que `t_wall_fin − t_wall_inicio + 120 s`;
   - se solapa con otra sesión del mismo usuario (no puede haber dos sesiones a la vez entre dispositivos);
   - no hay latidos que cubran los tramos de estudio.
5. Si el servidor y el cliente discrepan, prevalece el valor del servidor y la sesión se marca `server_adjusted = true`.
6. Funcionamiento sin conexión: la sesión se guarda localmente como `PENDING_SYNC`. El tótem muestra un nivel provisional que se confirma al sincronizar.
7. Modo invitado: el cliente aplica las mismas reglas de los pasos 1–3, pero no hay validación en servidor. Las sesiones quedan como `LOCAL_ONLY` y **su registro de eventos se conserva** para validarlas si el usuario crea una cuenta más adelante (§3.4).

---

## 3. Progresión por tótems

### 3.1 Dos contadores

- **Horas reales**: la suma del tiempo efectivo de las sesiones válidas. Es lo que se usa en las estadísticas por materia.
- **Horas de progreso**: horas reales + bonus de Manada. **Es lo único que determina el nivel.**

### 3.2 Escala de niveles

El límite inferior es inclusivo y el superior exclusivo.

| Nivel | Tótem | Rango de horas de progreso |
|---|---|---|
| 1 | Hormiga | 0 – < 15 |
| 2 | Ardilla | 15 – < 50 |
| 3 | Zorro | 50 – < 150 |
| 4 | Lobo | 150 – < 350 |
| 5 | Oso | 350 – < 600 |
| 6 | Ballena | 600 – < 800 |
| 7 | Elefante | ≥ 800 (nivel máximo) |

Los umbrales se guardan en la tabla `level_definitions` (§5) y no en el código, para poder ajustarlos sin publicar una versión nueva.

### 3.3 Cálculo

```
function nivel(progress_seconds):
    h = progress_seconds / 3600
    def = última fila de level_definitions con min_hours <= h
    sig = fila siguiente (o null si es Elefante)
    return {
        animal: def.animal,
        horas_totales: h,
        horas_restantes: sig ? sig.min_hours - h : null,   // null en Elefante: «nivel máximo»
        progreso_tramo: sig ? (h - def.min_hours) / (sig.min_hours - def.min_hours) : 1
    }
```

- El nivel **nunca baja**. Aunque una sesión ya sincronizada se invalide más tarde por una auditoría del servidor, se conserva el animal ya desbloqueado (`max_level_reached`). Las horas sí se corrigen.
- La pantalla de desbloqueo aparece una sola vez por nivel, en el primer resumen en que se cruza el umbral.
- Siempre visibles en Inicio: animal actual, horas totales de progreso y horas restantes, con precisión de minutos (por ejemplo «faltan 3 h 12 min»).

### 3.4 Modo invitado y paso a cuenta

**Qué puede hacer un invitado:**
- Usar todo lo individual: los dos modos de tiempo, el Modo Estricto, el bloqueo, las materias, las estadísticas, los sonidos y la subida de nivel.
- El nivel se calcula **en el dispositivo** con la misma función de §3.3 y se marca como **no verificado**.

**Qué no puede hacer:**
- Manada: requiere cuenta, porque necesita identidad, salas en el servidor y un cálculo de bonus fiable. Por eso un invitado nunca tiene horas de bonus.
- Copia en la nube ni sincronización entre dispositivos. Si desinstala la app o cambia de móvil, pierde el historial. La app lo avisa al cumplir 5 h, 15 h (primer tótem) y cada nivel nuevo.

**Al crear la cuenta (vinculación):**
1. El usuario se registra desde Ajustes → Cuenta o desde la pestaña Manada.
2. El cliente sube todas las sesiones `LOCAL_ONLY` con sus registros de eventos.
3. El servidor las valida con las mismas reglas de §2.6. Las que fallan quedan `INVALIDATED` (motivo `V_GUEST_IMPORT_REJECTED`) y no suman.
4. Se recalculan las horas reales, las de progreso y el nivel. Si el nivel verificado sale más bajo que el que veía el invitado, **se muestra el verificado**. La regla de que el nivel nunca baja (§3.3) solo se aplica a partir de este momento.
5. El identificador local del invitado se sustituye por el `user_id` de la cuenta y el nivel deja de estar marcado como no verificado.

Si en el dispositivo ya había una cuenta iniciada antes, el historial del invitado se **fusiona** con el de esa cuenta. Las sesiones que se solapen en el tiempo con otras de la cuenta se descartan.

---

## 4. Bloqueo de distracciones en segundo plano

### 4.1 Contrato común (módulo nativo `FocusGuard`)

```ts
interface FocusGuard {
  permissionsStatus(): Promise<PermissionReport>;
  requestPermissions(kind: PermissionKind): Promise<void>;
  pickBlockedApps(): Promise<BlocklistToken>;        // selector del sistema en iOS, lista propia en Android
  startShield(cfg: { blocklist: BlocklistToken; strict: boolean; endsAtMono?: bigint }): Promise<void>;
  stopShield(reason: 'completed' | 'formal_stop' | 'invalidated'): Promise<void>;
  onViolation(cb: (v: ViolationCode, evidence: object) => void): Unsubscribe;
  onHeartbeat(cb: (tMono: bigint) => void): Unsubscribe;
}
```

### 4.2 iOS

| Necesidad | API |
|---|---|
| Autorización | `FamilyControls` → `AuthorizationCenter.requestAuthorization(for: .individual)` |
| Elegir las apps | `FamilyActivityPicker`. Devuelve tokens opacos: la app nunca conoce los nombres. |
| Bloquear | `ManagedSettingsStore().shield.applications = tokens` |
| Bloqueo que sobrevive al cierre de la app | El escudo vive en `ManagedSettings` (lo gestiona el sistema), así que **forzar el cierre de TOTEM no desbloquea**. |
| Final programado | Extensión `DeviceActivityMonitor` con un `DeviceActivitySchedule` hasta el fin del temporizador. En `intervalDidEnd` retira el escudo aunque la app esté cerrada. |
| Pantalla de escudo | Extensiones `ShieldConfiguration` y `ShieldAction`. La acción anota un intento de acceso en el App Group compartido. |
| Notificaciones | iOS no permite que una app silencie las de otras. Se guía al usuario para crear un **Modo Concentración** del sistema y se ofrece un atajo que se activa al empezar. Lo que sí se bloquea son las apps. |
| Detectar la evasión | La revocación de la autorización se detecta al volver a primer plano y desde la extensión (`V_PERMISSION_REVOKED`). Como las apps están protegidas por el escudo, abrir una app bloqueada no es posible sin revocar antes el permiso. |
| Distracción sin Estricto (§2.5.1) | El escudo muestra el botón secundario *Abrir igualmente* solo en sesiones no estrictas. `ShieldActionDelegate` quita ese token del escudo, abre una **ventana de liberación** de 5 min (configurable entre 1 y 15) y anota `DISTRACTION_START` en el App Group. El escudo se vuelve a aplicar al regresar a TOTEM o al terminar la ventana (con un `DeviceActivitySchedule` creado para ella). iOS no expone qué app está en primer plano, así que **se descuenta la ventana completa**, salvo que el usuario vuelva antes a TOTEM. |
| Ejecución en segundo plano | Modo de fondo `audio` (§7) mientras suena el ambiente. Sin sonido, los latidos se sustituyen por los eventos de la extensión `DeviceActivity` y una Live Activity con la cuenta. |

En iOS, si el usuario fuerza el cierre de TOTEM, **el bloqueo continúa**, pero la sesión se invalida igualmente porque se pierden los latidos. Así se cumple la regla de negocio y, a la vez, se protege el bloqueo hasta su final.

### 4.3 Android

> **Cambio respecto a la primera versión:** ya no se usa el servicio de accesibilidad. Google Play Protect bloquea automáticamente las APK instaladas fuera de Play que piden accesibilidad, porque es la vía que usan muchos troyanos bancarios. La versión 1.1 usa **datos de uso** y una **pantalla superpuesta**, que no están en esa lista.

| Necesidad | API |
|---|---|
| Saber qué app está en primer plano | `UsageStatsManager.queryEvents` consultado cada 500 ms desde el servicio en primer plano (eventos `ACTIVITY_RESUMED`). Requiere el permiso especial **Acceso a datos de uso** (`PACKAGE_USAGE_STATS`). |
| Bloquear | Al detectar un paquete de la lista negra, el servicio añade una ventana `TYPE_APPLICATION_OVERLAY` a pantalla completa con la pantalla de bloqueo de TOTEM. Requiere **Mostrar sobre otras apps** (`SYSTEM_ALERT_WINDOW`). «Volver a TOTEM» abre la app desde un toque en esa ventana, así que no lo frenan las restricciones de arranque en segundo plano de Android 15. |
| Mantener vivo el proceso | `ForegroundService` (`foregroundServiceType="specialUse"`) con notificación persistente de la sesión |
| Silenciar notificaciones | `NotificationManager.setInterruptionFilter(INTERRUPTION_FILTER_PRIORITY)` (requiere `ACCESS_NOTIFICATION_POLICY`). Al terminar se restaura el filtro previo. |
| Modo Estricto | La pantalla de bloqueo solo ofrece «Volver a TOTEM» y no se puede cerrar con Atrás. Sin accesibilidad no se puede impedir que el usuario abra Ajustes para forzar la detención; si lo hace, la sesión se invalida (`V_APP_KILLED`). |
| Distracción sin Estricto (§2.5.1) | La pantalla de bloqueo ofrece también «Abrir igualmente». Al elegirlo, se libera ese paquete y el servicio mide, con los mismos eventos de uso, el tiempo exacto que pasa en primer plano. En cuanto el usuario sale de él, se vuelve a bloquear. |
| Detectar la evasión | Si durante la sesión se retira el acceso a datos de uso o el permiso de superposición → `V_PERMISSION_REVOKED`. Si el proceso muere → al relanzar se detecta la sesión de otro proceso → `V_APP_KILLED`. |
| Optimización de batería | Se pide la exención (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) y se avisa en la comprobación previa de fabricantes con gestión agresiva de procesos. |

### 4.4 Reglas de bloqueo comunes

- Las apps del sistema esenciales nunca se bloquean: teléfono, mensajes de emergencia y la propia TOTEM.
- Las llamadas entrantes no son una violación. Abrir el marcador tampoco.
- El bloqueo se activa **antes** del evento `START`. Si falla, la sesión pasa a `CANCELLED`.
- El bloqueo se retira **después** del evento final. Si la app muere, en iOS lo retira la extensión al acabar el horario. En Android cae con el servicio y por eso esa sesión se invalida.

---

## 5. Modelo de datos

Esquema relacional en el servidor (Postgres). En el cliente se replica en SQLite, con las mismas tablas más `local_event_log` y `local_identity (local_id uuid, is_guest bool, linked_user_id uuid NULL)`. Un invitado usa `local_id` como `user_id` hasta que vincula su cuenta (§3.4). En el servidor nunca hay filas de invitados.

```sql
users (
  id uuid PK, display_name text, created_at timestamptz,
  timezone text,                          -- IANA, p. ej. 'Atlantic/Canary'; define el día del tope de bonus
  real_seconds bigint DEFAULT 0,          -- horas reales (desnormalizado, recalculable)
  progress_seconds bigint DEFAULT 0,      -- horas reales + bonus
  max_level_reached int DEFAULT 1
)

subjects (
  id uuid PK, user_id uuid FK, name text, archived bool DEFAULT false,
  UNIQUE (user_id, name)
)

blocklists (
  id uuid PK, user_id uuid FK, name text,
  platform text CHECK (platform IN ('ios','android')),
  payload bytea          -- iOS: FamilyActivitySelection serializada · Android: lista de package names
)

timer_templates (
  id uuid PK, user_id uuid FK, name text,
  blocks jsonb           -- [{"type":"STUDY","seconds":2700},{"type":"BREAK","seconds":600},...]
)

sessions (
  id uuid PK, user_id uuid FK, subject_id uuid FK NULL, device_id text,
  mode text CHECK (mode IN ('STOPWATCH','TIMERS')),
  strict bool, pack_session_id uuid FK NULL,
  status text CHECK (status IN ('COMPLETED','STOPPED','INVALIDATED','CANCELLED','PENDING_SYNC','LOCAL_ONLY')),
                                          -- LOCAL_ONLY: sesión de invitado, solo en el cliente
  invalid_reason text NULL,               -- código V_*
  started_at timestamptz, ended_at timestamptz,
  effective_seconds int,                  -- tiempo de estudio validado (ya sin distracciones)
  distraction_count int DEFAULT 0,        -- solo sesiones no estrictas (§2.5.1)
  distraction_seconds int DEFAULT 0,      -- tiempo descontado por distracciones
  bonus_seconds int DEFAULT 0,            -- multiplicador de Manada, ya recortado por el tope diario
  bonus_capped bool DEFAULT false,        -- true si el tope de 1 h/día redujo el bonus
  server_adjusted bool DEFAULT false,
  sound_preset_id uuid NULL,
  event_log_hash text                     -- último hash de la cadena
)

session_blocks (
  session_id uuid FK, idx int, type text CHECK (type IN ('STUDY','BREAK')),
  planned_seconds int, actual_seconds int, completed bool,
  PRIMARY KEY (session_id, idx)
)

session_events (       -- registro de eventos subido; solo se añade
  session_id uuid FK, seq int, type text, t_mono bigint, t_wall timestamptz,
  boot_id text, payload jsonb, hash text,
  PRIMARY KEY (session_id, seq)
)

level_definitions (
  level int PK, animal text, min_hours numeric
)   -- (1,'Hormiga',0) (2,'Ardilla',15) (3,'Zorro',50) (4,'Lobo',150) (5,'Oso',350) (6,'Ballena',600) (7,'Elefante',800)

level_unlocks (
  user_id uuid FK, level int FK, unlocked_at timestamptz, session_id uuid FK,
  PRIMARY KEY (user_id, level)
)

packs (
  id uuid PK, code char(6) UNIQUE, host_id uuid FK,
  blocks jsonb, multiplier numeric DEFAULT 1.15,
  status text CHECK (status IN ('LOBBY','RUNNING','SURVIVED','BROKEN','EXPIRED')),
  start_at timestamptz NULL, created_at timestamptz, expires_at timestamptz
)

pack_members (
  pack_id uuid FK, user_id uuid FK, session_id uuid FK NULL,
  state text CHECK (state IN ('JOINED','READY','RUNNING','FINISHED','BROKE','LEFT_LOBBY','DISCONNECTED')),
  last_heartbeat_at timestamptz,
  PRIMARY KEY (pack_id, user_id)
)

sound_presets (        -- ver §7
  id uuid PK, owner_id uuid FK NULL,      -- NULL = preset del sistema
  name text, ambient jsonb, signals jsonb, break_behavior text
)

user_settings (
  user_id uuid PK FK, default_sound_preset_id uuid, presence_check_minutes int DEFAULT 50,
  ambient_volume real DEFAULT 0.6, signal_volume real DEFAULT 0.8
)
```

**Índices:** `sessions(user_id, started_at)` y `sessions(user_id, subject_id, status)` para estadísticas; `packs(code) WHERE status='LOBBY'`.

**Estadísticas por materia:** `SUM(effective_seconds) FROM sessions WHERE status IN ('COMPLETED','STOPPED') GROUP BY subject_id`, con filtro de rango temporal. El bonus de Manada **no** entra en las estadísticas por materia; solo cuenta para el progreso.

---

## 6. Sesiones en Manada

> **Implementación actual (v1.1): sin servidor propio.** Las salas usan un broker MQTT público sobre WebSocket seguro, que solo reenvía mensajes. Cada cliente calcula el mismo veredicto a partir de los mismos datos. Es la forma de tener Manada sin cuentas ni infraestructura. El diseño con servidor autoritativo de esta sección sigue siendo el objetivo para cuando haya cuentas (§6.4).

### 6.1 Ciclo de vida de la sala

1. **Crear**: el anfitrión elige los bloques. El Modo Estricto es **obligatorio**. Se genera un código de 6 caracteres sin ambiguos (sin 0/O ni 1/I). El primer carácter indica qué broker usa la sala: el anfitrión prueba los brokers en orden, se queda con el primero que responde y todos los miembros se conectan a ese mismo.
2. **Unirse**: con el código. Entre 2 y 8 miembros. No se puede entrar si la sala ya empezó o se cerró.
3. **Sala de espera**: cada miembro elige su materia, pasa la comprobación de permisos y marca **Listo**. El anfitrión puede iniciar cuando hay al menos 2 y todos están listos.
4. **Arranque sincronizado**: el anfitrión publica `startAt = su_reloj + 10 s` junto con `hostNow` (su reloj en ese instante) y la **lista de salida** (`roster`). Cada cliente corrige el desfase (`hostNow − reloj_local`) y arranca bloqueo, temporizador y sonido a la vez. En la prueba con dos clientes, las sesiones empezaron con 63 ms de diferencia.
5. **Llegar tarde**: si la app estaba en segundo plano, arranca al volver si no han pasado más de 60 s; si han pasado más, cuenta como abandono.
6. **Cierre**: cada miembro publica `FINISHED` (con su tiempo) o `BROKE` al terminar su sesión.

**Mensajes** (temas bajo `totem-estudio-7f3a/v1/<código>/`, todos retenidos):

| Tema | Lo publica | Contenido |
|---|---|---|
| `room` | anfitrión | bloques, multiplicador, estado (`LOBBY`, `RUNNING`, `CLOSED`), `startAt`, `hostNow`, `roster` |
| `m/<id>` | cada miembro | nombre y estado: `JOINED`, `READY`, `RUNNING`, `FINISHED`, `BROKE` o `LEFT` |
| `p/<id>` | cada miembro (con testamento MQTT) | conectado / desconectado |

Al salir de la sala de espera, cada cliente borra sus mensajes retenidos.

### 6.2 Mecánica de supervivencia

```
veredicto (lo calcula cada cliente, con los mismos datos):
    si algún miembro del roster está en BROKE o LEFT          → BROKEN
    si todos los del roster están en FINISHED                  → SURVIVED
    si ha pasado startAt + duración + 5 min sin todos FINISHED → BROKEN
    en otro caso                                               → pendiente

al resolverse, en mi dispositivo:
    bonus_bruto = SURVIVED y mi sesión COMPLETED ? round(efectivo × (multiplicador − 1)) : 0
    disponible  = max(0, 3600 − bonus_ya_concedido_hoy)   -- tope diario de 1 h
    bonus = min(bonus_bruto, disponible)
```

Romper el bloqueo en Manada significa que la propia sesión acaba `INVALIDATED`: cierre forzado, permiso retirado o reloj manipulado. En ese caso:
- Ese miembro pierde su tiempo, igual que en solitario.
- El resto ve al momento «1 de 2 siguen» y conserva su tiempo base, pero nadie recibe bonus.

**Tope diario del bonus:** como máximo **1 h (3.600 s) de bonus al día por usuario**, sume las salas que sume.
- El «día» es el día natural local y se cuenta en el que **termina** la sesión.
- Si una sala da más bonus del que queda disponible, se concede solo lo que queda y la diferencia se pierde. No se arrastra al día siguiente.
- El tiempo base de estudio no tiene tope; el límite solo afecta al bonus.
- Ejemplo: con ×1,15, el tope se alcanza con unas 6 h 40 min de estudio en Manadas superadas en un mismo día.
- El resumen indica cuándo el bonus se ha recortado por el tope.

### 6.3 Desconexión de red frente a ruptura

Una caída de red **no** es una violación: el bloqueo local sigue funcionando sin conexión.
- El cliente MQTT reconecta solo, cada 3 s.
- Los estados están retenidos, así que al volver se recupera el estado de la sala.
- Mientras tanto, el resto ve a ese miembro «Sin conexión».
- Si no publica `FINISHED` antes de `startAt + duración + 5 min`, la sala se da por rota.

### 6.4 Límites conocidos de la versión sin servidor

- **Confianza**: el veredicto se calcula en cada dispositivo. Una app modificada podría mentir sobre su estado. Con cuentas y servidor, el bonus pasaría a calcularlo solo el servidor, como se diseñó en un principio.
- **Brokers públicos**: son servicios gratuitos de prueba, sin garantía de disponibilidad. Cualquiera que conozca el código puede leer los mensajes de la sala, que contienen nombres y estados. Por eso la app pide no poner datos personales en el nombre.
- **Para producción**: hay que sustituir `BROKERS` en `app/src/lib/pack.ts` por un broker propio con autenticación, como Mosquitto o EMQX alojados, o la capa gratuita de HiveMQ Cloud o EMQX Serverless.

---

## 7. Módulo de sonido

### 7.1 Referencia: análisis del vídeo «POMODORO RUIDO AZUL.mp4»

Analicé la pista de audio del vídeo adjunto (2 h 00 min 16 s, AAC estéreo a 44,1 kHz). Este es su comportamiento medido:

| Elemento | Medición |
|---|---|
| Estructura | 4 ciclos de **25 min de trabajo + 5 min de descanso** = 120 min |
| Sonido ambiente | Ruido continuo y estacionario a −19,4 dBFS por canal, sin modulación. **No se detiene en los descansos.** El audio del vídeo es un bucle de 66,86 s. |
| Espectro del ruido | Sube unos +2,5 dB por octava desde 20 Hz hasta un máximo en ~340 Hz y cae en vertical a partir de ~700 Hz (−53 dB a 960 Hz). Canales casi independientes (coherencia ≈ 0,13). |
| Señal de fin de trabajo | Tono de ≈ 1,6 kHz de **≈ 2 s** (en 25:00, 55:04, 85:08 y 115:12) |
| Señal de fin de descanso | El mismo tono, más largo: **≈ 5 s** (en 30:00, 60:03, 90:07 y 120:11) |
| Defecto | Silencio de 2 s en 71:41, dentro de un bloque de trabajo. Es un corte de edición que TOTEM no debe reproducir. |

**Sobre el nombre:** sí es *ruido azul* (gana energía con la frecuencia), pero recortado con un paso bajo muy pronunciado en ~700 Hz. Por eso suena grave y apagado, y no siseante como el ruido azul completo. La primera versión de TOTEM lo aproximaba con un paso bajo suave y espectro plano. Desde la 1.2 se sintetiza a partir del perfil medido a 1/24 de octava (`app/tools/ref_blue_noise_profile.json`): coincide con el original con un error de 0,27 dB entre 30 y 900 Hz, el mismo nivel y la misma coherencia estéreo. Se guarda en FLAC sin pérdidas dentro del `.mp4`, porque el códec AAC añadía ruido en la zona de la caída.

**Los sonidos no se extraen del vídeo**, porque el audio de terceros puede tener derechos. Se recrean por síntesis con los parámetros medidos.

### 7.2 Funcionalidades

- **Capa ambiente**: un sonido continuo durante la sesión. Se elige del catálogo o se desactiva.
- **Capa de señales**: avisos sonoros en las transiciones de bloque, con una señal **distinta para cada tipo de transición** (como en el vídeo: corta al empezar la pausa y larga al volver al estudio).
- **Comportamiento en pausas** (por preset): `CONTINUE` (como el vídeo), `DUCK` (−12 dB) o `STOP`.
- Volumen independiente para el ambiente y para las señales. Fundido de entrada de 2 s al empezar y de salida de 3 s al terminar.
- Temporizador para apagar el sonido después de la sesión (0, 5 o 15 min), útil en Cronómetro.
- Vista previa de 5 s de cada sonido en la configuración de sesión.

### 7.3 Catálogo inicial

| Preset | Generación | Parámetros |
|---|---|---|
| **Pomodoro ruido azul** (por defecto, réplica del vídeo) | Ruido conformado con el perfil medido del vídeo (1/24 de octava) | −19,4 dBFS, coherencia L/R medida, FLAC en MP4 (con copia AAC de reserva) |
| Ruido blanco | Gaussiano | plano |
| Ruido rosa | Filtro de Voss-McCartney o Paul Kellet | −3 dB/oct |
| Ruido marrón | Integración con fuga (*leaky integrator*) | −6 dB/oct |
| Ruido azul (técnico) | Diferenciación del rosa | +3 dB/oct, con atenuación de agudos por encima de 8 kHz por confort |
| Lluvia, café, bosque | Loops grabados con licencia | 2–5 min, cruce gapless con fundido de 2 s |

Los ruidos se **generan en tiempo real**. Así ocupan 0 MB, nunca tienen un corte de bucle y no pueden reproducir el silencio del vídeo. Solo los paisajes sonoros usan archivos.

**Señales** (síntesis): seno de 1,6 kHz con envolvente ADSR. Fin de estudio: 2 s con 2 pulsos. Fin de pausa: 5 s con 3 pulsos ascendentes. Fin de sesión: una señal propia, diferenciada de las dos anteriores.

### 7.4 Preset por defecto «Pomodoro ruido azul»

Se crea automáticamente en la instalación, junto con una plantilla de temporizador homónima:

```json
{
  "template": [
    {"type":"STUDY","seconds":1500},{"type":"BREAK","seconds":300},
    {"type":"STUDY","seconds":1500},{"type":"BREAK","seconds":300},
    {"type":"STUDY","seconds":1500},{"type":"BREAK","seconds":300},
    {"type":"STUDY","seconds":1500},{"type":"BREAK","seconds":300}
  ],
  "sound_preset": {
    "ambient": {"generator":"noise","filter":"lowpass","cutoff_hz":650,"order":4,"level_dbfs":-22},
    "signals": {
      "study_end": {"tone_hz":1600,"duration_ms":2000,"pulses":2},
      "break_end": {"tone_hz":1600,"duration_ms":5000,"pulses":3},
      "session_end": {"tone_hz":1200,"duration_ms":3000,"pulses":1}
    },
    "break_behavior": "CONTINUE"
  }
}
```

Esta plantilla da **100 min de estudio efectivo** por sesión completada. Las cuatro pausas, 20 min en total, no computan.

### 7.5 Arquitectura técnica del audio (módulo nativo `AmbientAudio`)

| Aspecto | iOS | Android |
|---|---|---|
| Motor | `AVAudioEngine` + `AVAudioSourceNode` (generador) + `AVAudioUnitEQ` (filtro) | Oboe (AAudio) con *callback* de generación, o `AudioTrack` en modo streaming |
| Reproducción en segundo plano | `UIBackgroundModes: audio`, sesión `.playback` con `.mixWithOthers` opcional | El mismo `ForegroundService` de la sesión con tipo `mediaPlayback` |
| Interrupciones (llamadas) | Se observa `AVAudioSession.interruptionNotification` y se reanuda con fundido | `AudioFocusRequest` con `AUDIOFOCUS_GAIN`. Ante una pérdida transitoria se pausa y después se reanuda. |
| Señales con «No molestar» activo | Al ser audio de la propia app en reproducción, no las silencia el Modo Concentración | Se reproducen con `USAGE_MEDIA` en la misma sesión de audio, así que no las afecta el filtro de interrupciones que activa TOTEM |
| Sincronización con el temporizador | Las señales se **programan contra el reloj monotónico de la sesión**, no con temporizadores de UI. Así suenan a su hora aunque la app esté en segundo plano o con la pantalla apagada. | Ídem |

**Reglas:**
- El sonido **no interviene en la validación del tiempo**. Si el audio falla, la sesión continúa; se registra un evento `AUDIO_ERROR` y se intenta reiniciar el motor.
- Silenciar o cambiar el sonido durante la sesión está permitido incluso en Modo Estricto. No es una distracción.
- En **Manada**, cada miembro elige su propio sonido ambiente, pero las señales caen en el mismo instante para todos porque los bloques se derivan del mismo `start_at` del servidor.
- Accesibilidad: cada señal sonora va acompañada de una vibración con un patrón distinto por tipo, para quien estudie sin sonido.

---

## 8. Componentes del sistema

```mermaid
flowchart LR
    subgraph Cliente
      UI[Pantallas y flujos] --> SE[SessionEngine<br/>máquina de estados + bloques]
      SE --> EL[(Registro de eventos<br/>SQLite cifrado)]
      SE --> FG[FocusGuard<br/>módulo nativo]
      SE --> AA[AmbientAudio<br/>módulo nativo]
      SE --> LV[LevelService]
      SY[SyncService] --> EL
    end
    subgraph Servidor
      API[API REST] --> DB[(Postgres)]
      VAL[Validador de sesiones] --> DB
      RT[Canal tiempo real<br/>Manada] --> PK[PackCoordinator]
      PK --> DB
    end
    SY <--> API
    SE <--> RT
```

| Componente | Responsabilidad |
|---|---|
| `SessionEngine` | Ejecuta la máquina de estados de §2.2, avanza los bloques, escribe los eventos y calcula el tiempo efectivo provisional |
| `FocusGuard` | Activa y retira el bloqueo, detecta violaciones y emite latidos (§4) |
| `AmbientAudio` | Genera el ambiente y programa las señales (§7) |
| `LevelService` | Función pura de §3.3. La misma implementación se usa en el cliente (provisional) y en el servidor (definitivo). |
| `SyncService` | Sube las sesiones `PENDING_SYNC` con reintentos exponenciales y aplica las correcciones del servidor |
| `Validador de sesiones` | Recalcula y verifica cada sesión subida (§2.6) y actualiza `real_seconds`, `progress_seconds` y `level_unlocks` en una transacción |
| `PackCoordinator` | Gestiona las salas y su estado, el arranque sincronizado, los latidos y el cálculo del bonus (§6) |

---

## 9. Puntos abiertos

1. ~~¿Abrir una app de la lista negra fuera del Modo Estricto invalida la sesión?~~ **Decidido: solo se avisa** y se descuenta el tiempo de distracción (§2.5.1).
2. ~~¿El bonus de Manada debe tener un tope diario?~~ **Decidido: máximo 1 h de bonus al día por usuario** (§6.2).
3. ~~¿Hace falta cuenta obligatoria?~~ **Decidido: cuenta opcional, con modo invitado** solo local, nivel no verificado y sin Manada. Se puede vincular a una cuenta más adelante (§3.4).

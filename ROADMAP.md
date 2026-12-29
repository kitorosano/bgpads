# ROADMAP — BGPads

Registro vivo y numerado de etapas implementadas, planificadas y futuras del monorepo **BGPads** (`@bgpads/desktop`, `@bgpads/remote`, `@bgpads/shared` y futuro `@bgpads/relay`).

> **Convención:** cada etapa se numera de forma secuencial (`Etapa 0`, `Etapa 1`, …) con sub-etapas (`N.1`, `N.2`, …) para facilitar el seguimiento y agregar nuevas etapas al final siguiendo la [plantilla estándar](#cómo-agregar-una-nueva-etapa).

---

## Índice de etapas

| Etapa | Nombre | Versión | Estado | Prioridad |
| --- | --- | --- | --- | --- |
| 0 | Base fundacional | `v1.x – v2.0.0` | ✅ Completada | — |
| 1 | Protocolo Request/Response y confiabilidad | `v3.0.0` | ✅ Completada | P0 · Crítica |
| 2 | Conectividad y UX en vivo | `v3.0.0` | ✅ Completada | P1 · Alta |
| 3 | Motor musical del Metrónomo | `v3.0.0` | ✅ Completada | P1 · Alta |
| 4 | Rediseño UI/UX Desktop y ventana única | `v3.0.0` | ✅ Completada | P2 · Media |
| 5 | Higiene técnica y estabilización | `v3.0.0` | ✅ Completada | P2 · Media |
| 6 | Expansión, seguridad LAN, PWA y distribución | `v3.0.0` | ✅ Completada | P3 · Baja |
| 7 | Estabilización, portabilidad y audio hot-plug | `v3.1.0` | ✅ Completada | P1 · Alta |
| 8 | Control Remoto vía Internet (WSS Relay) | `v4.0.0 – v4.1.3` | ✅ Completada | P1 · Alta |
| 9 | Servidor Relay propio y opciones avanzadas | `v4.x+` | 🟡 Planificada | P4 · Muy baja |
| 10 | Guía e información de Control Remoto | `v4.2.0` | ✅ Completada | P3 · Baja |

---

## Etapa 0 — Base fundacional

> **Estado:** ✅ Completada · **Versión:** `v1.x – v2.0.0` · **Prioridad:** —
> Consolida la arquitectura monorepo, el motor de audio, el metrónomo y la primera versión funcional de BGPads Remote en red local.

### 0.1 Arquitectura y paquete compartido
- [x] Monorepo configurado con `pnpm workspaces` (`desktop`, `remote`, `packages/shared`).
- [x] Paquete `@bgpads/shared` con constantes, tipos y utilidades de validación centralizadas (`audio.ts`, `tonalPad.ts`, `validation.ts`).
- [x] Tipos, validadores y serializadores del protocolo remoto (`RemoteState`, `RemoteCommand`, `RemoteCommandRequest`, `RemoteCommandResponse`).

### 0.2 Motor de audio y reproducción (Desktop)
- [x] Motor de audio basado en Web Audio API (`AudioEngine.ts`) con caché de buffers (`AudioBufferCache.ts`) y precarga asíncrona por pista.
- [x] Crossfade automático entre pads y fade-out suave al detener (duración configurable).
- [x] Control de volumen independiente por pad (hasta 300%).
- [x] Selección de dispositivo de salida de audio independiente para pads y metrónomo.
- [x] Seguimiento de progreso de reproducción (`playbackProgress`, `currentTime`, `duration`) y estado de fade-out.
- [x] Resultado real de reproducción (`AudioPlayResult`: `played`, `stopped`, `superseded` o error) sin rechazos no capturados en la UI.

### 0.3 Gestión de pads y setlist (Desktop)
- [x] Pads de archivos de audio locales (MP3).
- [x] Banco de pads tonales configurable con validación periódica y resolución de rutas por tonalidad.
- [x] Reordenamiento por drag & drop y edición mediante menú contextual (nombre, color, volumen, BPM, compás, cambio de archivo, borrado).
- [x] Atajos de teclado automáticos por posición y personalizados por pad.
- [x] Importación y exportación de setlists/pistas en JSON.
- [x] Protección de pads activos (en reproducción o en fade-out) frente a eliminación/limpieza.
- [x] Persistencia automática de configuración y estado de ventana.

### 0.4 Metrónomo (Desktop)
- [x] Scheduler de precisión con Web Audio API.
- [x] BPM y compás configurables por pad con persistencia del último tempo activo.
- [x] Acentos interactivos y personalización de frecuencia, decaimiento, armónicos y volumen (normal y acentuado).

### 0.5 Interfaz y experiencia (Desktop)
- [x] Navegación integrada en una sola ventana principal (Pads, Preferencias, Conexión Remota y Acerca de) manteniendo audio, metrónomo y control remoto activos.
- [x] Soporte de temas claro y oscuro alineados con `design.md`.
- [x] Internacionalización completa en Español e Inglés.

### 0.6 Control Remoto — Servidor y protocolo IPC (Desktop)
- [x] Servidor HTTP + WebSocket integrado en puerto `17891` que sirve el bundle de `@bgpads/remote`.
- [x] Descubrimiento de red LAN y generación de código QR / payload de conexión.
- [x] Sincronización de `RemoteState` hacia clientes conectados con throttling de `100 ms` para progreso y envío inmediato ante cambios relevantes.
- [x] Protocolo Request/Response con `requestId` en `remoteControlServer.ts`: respuesta ACK/Error enviada únicamente al cliente emisor.
- [x] Puente IPC en proceso main (`remoteCommandBridge.ts`) con seguimiento de solicitudes pendientes, detección de `requestId` duplicado, timeouts (`REMOTE_COMMAND_TIMEOUT_MS = 10000`) y cancelación ordenada ante cierre/recarga/caída del renderer o `before-quit`.
- [x] Exposición de canales `onRemoteCommandRequest` y `sendRemoteCommandResponse` en preload.
- [x] Ejecución real y asíncrona en renderer (`useRemoteControl.ts`, `MainPage.tsx`, `usePlaybackActions.ts`) devolviendo ACK solo tras completar la operación o errores estructurados (`DESKTOP_NOT_READY`, `TRACK_NOT_FOUND`, `PLAYBACK_FAILED`, `PLAYBACK_SUPERSEDED`, `INVALID_TRACK_CHANGES`, `INVALID_REORDER`, `TRACK_ACTIVE`, `TONAL_BANK_NOT_CONFIGURED`, `TONAL_BANK_CHANGED`, `TONAL_KEY_UNAVAILABLE`, `TONAL_BANK_VALIDATION_FAILED`, `COMMAND_FAILED`).

### 0.7 Control Remoto — App Web (`@bgpads/remote`)
- [x] Autoconexión en red LAN y pantalla de conexión manual con guardado del último host.
- [x] Ciclo de vida WebSocket con timeout de conexión y reconexión automática con backoff exponencial.
- [x] Screen Wake Lock durante sesión conectada y feedback háptico.
- [x] Visualización de reproducción, progreso interpolado, fade-out y beat del metrónomo.
- [x] Controles de reproducción (play/stop/metrónomo) y modo edición (editar, eliminar, reordenar táctil, agregar pad tonal).

---

## Etapa 1 — Protocolo Request/Response y confiabilidad

> **Estado:** ✅ Completada · **Versión:** `v3.0.0` · **Prioridad:** P0 · Crítica
> Cierra la migración al protocolo con `requestId` y elimina el soporte de comandos legacy.

- [x] Adaptar `@bgpads/remote` (`useRemoteConnection.ts`) al protocolo Request/Response:
  - Generar `requestId` único por comando.
  - Registrar solicitudes pendientes con timeout en cliente.
  - Parsear y resolver `RemoteCommandResponse` (distinguir mensajes `RemoteState` vs `RemoteCommandResponse`).
- [x] Actualizar la UI de `@bgpads/remote` para reflejar confirmaciones reales:
  - Estados de carga/pendiente en botones y formularios.
  - Feedback visual claro ante errores (`error.code` / `error.message`).
  - No cerrar `PadEditor` ni `TonalPadPicker` hasta recibir ACK exitoso.
- [x] Retirar la compatibilidad temporal con comandos legacy sin `requestId` (main, preload, renderer y `remoteControlServer.ts`) una vez migrado `@bgpads/remote`.
- [x] Agregar validador dedicado para `beatAccents` (`isValidBeatAccents`) y reutilizar `isValidObject` / `isValidText` en `isRemoteCommandResponse`.

---

## Etapa 2 — Conectividad y UX en vivo

> **Estado:** ✅ Completada · **Versión:** `v3.0.0` · **Prioridad:** P1 · Alta
> Mejoras directas de ergonomía y configuración para uso en escenario y ensayo.

- [x] Rediseñar la sección de conexión remota en Desktop:
  - Permitir elegir el dispositivo objetivo (**iOS** vs **Android**) para mostrar las opciones de conexión compatibles en cada plataforma.
  - Permitir elegir el tipo de red (**Wi-Fi LAN** vs **Tailscale**) antes de exponer QR, IP o URL con puerto.
- [x] Mejorar la accesibilidad y tamaño del botón de metrónomo en `@bgpads/remote`: convertirlo en un botón redondo flotante (`MetronomeFab`) al alcance del pulgar.
- [x] Rediseñar la UI del modal de edición de pad (`PadEditor`) en `@bgpads/remote` para mejorar legibilidad y uso táctil en móvil.

---

## Etapa 3 — Motor musical del Metrónomo

> **Estado:** ✅ Completada · **Versión:** `v3.0.0` · **Prioridad:** P1 · Alta
> Corrección musical de fondo antes de exponer controles avanzados en Remote.

- [x] Investigar gestión de compases en metrónomos de referencia y mejorar la lógica musical de BGPads según el compás ingresado:
  - Diferenciar compases simples (`2/4`, `3/4`, `4/4`) y compuestos (`6/8`, `9/8`, `12/8`) con agrupación real de pulsos.
  - Definir comportamiento correcto del BPM según figura/unidad de pulso y denominador del compás.
  - Incorporar subdivisiones y jerarquía de acentos (fuerte, secundario, débil) acordes al compás.
- [x] Control de metrónomo (BPM, compás, acentos) y ajuste rápido de volumen en vivo desde Remote.

---

## Etapa 4 — Rediseño UI/UX Desktop y ventana única

> **Estado:** ✅ Completada · **Versión:** `v3.0.0` · **Prioridad:** P2 · Media
> Alinea la interfaz con `design.md` y unifica la navegación en una sola ventana.

- [x] Navegación integrada en la ventana principal: reemplazar el contenido de la ventana principal al abrir `Preferencias`, `Control Remoto` o `Ayuda` / `Acerca de` en lugar de abrir ventanas auxiliares separadas.
- [x] Implementar el rediseño visual de Desktop alineado con `design.md` (tonal layering, regla no-line, superficies glass/gradiente, tipografía Space Grotesk + Inter, pads/sliders/botones estilo hardware y pulido visual general).
- [x] Mejorar la UX/UI del FAB (`AddPadFab`) para agregar un pad tonal o un archivo de audio.

---

## Etapa 5 — Higiene técnica y estabilización

> **Estado:** ✅ Completada · **Versión:** `v3.0.0` · **Prioridad:** P2 · Media
> Limpieza técnica y consolidación de configuración productiva.

- [x] Restaurar `CONFIG_FILE_NAME` a `'bgpads-config.json'` con migración segura del archivo `bgpads-config-test.json` → `bgpads-config.json`.
- [x] Limpiar archivos residuales (`src/renderer/src/components/TonalPadPicker.tsx`, `preview_metronome.html`) y corregir rutas de imágenes en `README.md`.

---

## Etapa 6 — Expansión, seguridad LAN, PWA y distribución

> **Estado:** ✅ Completada · **Versión:** `v3.0.0` · **Prioridad:** P3 · Baja
> Evolución de seguridad local, experiencia instalable, formatos de audio y releases automatizados.

- [x] Gestión de clientes conectados desde Desktop y seguridad/aprobación opcional en LAN (PIN o autorización).
- [x] PWA instalable completa en `@bgpads/remote` (manifest, iconos y app shell offline).
- [x] Soporte de formatos de audio adicionales (WAV, OGG, FLAC, M4A) y opción de loop por pad.
- [x] Pipeline de releases automatizado y auto-actualizaciones con `electron-updater`.

---

## Etapa 7 — Estabilización, portabilidad y audio hot-plug

> **Estado:** ✅ Completada · **Versión:** `v3.1.0` · **Prioridad:** P1 · Alta
> Consolidación post-v3.0.0: migración de configs antiguas, portabilidad de setlists, UX de conexión remota, optimización de recursos y recuperación de salidas de audio.

### 7.1 Migración de configuración legacy (v1.2.0 → v3.0.0)
- [x] Normalizar y migrar automáticamente el esquema de `tracks[]` desde `bgpads-config.json` de **v1.2.0** al formato actual (con backup previo antes de sobrescribir):
  - `file: string` → `source: { type: 'file', path: string }`.
  - Agregar `keybindingMode` por defecto (`'custom'` si tenía atajo asignado, `'auto'` en caso contrario).
  - Completar `bpm` y `timeSignature` cuando falten usando los valores por defecto configurados.

### 7.2 Setlists portables y archivos faltantes (estilo OBS)
- [x] Detectar archivos de audio inexistentes/no encontrados al importar un setlist (o al cargar pads) desde otro equipo, usuario o estructura de carpetas.
- [x] Mostrar un modal/asistente de **archivos faltantes** (similar a OBS) listando cada pad afectado y su ruta original, sin romper ni bloquear la aplicación.
- [x] Permitir **reemplazar / relocalizar** cada archivo faltante manualmente desde el selector de archivos (y opcionalmente buscar/reemapear por carpeta base o nombre de archivo) antes de completar la carga del pad.

### 7.3 Remote — Onboarding, conexión manual y desconexión
- [x] Mejorar la pantalla inicial de `@bgpads/remote` cuando no logra reconectarse o es la primera vez que ingresa:
  - Incluir onboarding inicial explicando cómo funciona la app y guiando al usuario a abrir la sección de conexión remota en Desktop.
  - Permitir elegir según sistema operativo (**iOS** / **Android**) entre ingresar la **IP** o el **nombre del equipo** (`.local`) para conectarse.
- [x] Agregar opción de **desconexión manual** en `@bgpads/remote` una vez establecida la conexión, con diálogo de confirmación previo antes de desconectarse/volver a la pantalla de conexión.

### 7.4 Rendimiento y consumo de recursos (Desktop / Electron)
- [x] Auditar y optimizar el uso de CPU y memoria de la aplicación de escritorio más allá de la precarga de audio (reducir overhead típico de Electron en idle, renders/animaciones continuas, timers, IPC y ciclo de vida de recursos; incluye Web Worker dedicado para el scheduler de `25 ms` del metrónomo).

### 7.5 Dispositivos de salida de audio y hot-plug (Desktop)
- [x] Corregir sincronización y hot-plug de dispositivos de salida (`tracksOutputDeviceId` / `metronomeOutputDeviceId`) cuando se conectan después de iniciar la app:
  - Escuchar `devicechange` globalmente (no solo en `SettingsPage`), re-enumerar dispositivos y re-aplicar el ruteo automáticamente al conectar o desconectar hardware.
  - Guardar metadatos de respaldo (`label`) junto al `deviceId` para recuperar el dispositivo si Chromium le asigna un nuevo ID al reconectarse.
  - Reciclar/recrear el `AudioContext` (conservando `AudioBufferCache` y re-conectando el grafo) o migrar el sink con fallback robusto (`new AudioContext({ sinkId })`) cuando `setSinkId()` falle o quede desincronizado.
  - Mostrar en `SettingsPage` el estado real del dispositivo configurado (conectado vs. desconectado / usando salida por defecto temporalmente) en lugar de ocultar silenciosamente el ID guardado.

---

## Etapa 8 — Control Remoto vía Internet (WSS Relay)

> **Estado:** ✅ Completada (`v4.0.0 – v4.1.3`, E2E verificado en iOS, Android y Windows vía Wi-Fi local, Internet WSS Relay y Tailscale) · **Versión:** `v4.0.0 – v4.1.3` · **Prioridad:** P1 · Alta
> Incorpora control remoto entre redes distintas mediante un WebSocket Secure Relay (WSS) alojado en VPS propio. Complementa el control local existente sin reemplazarlo ni hacerlo dependiente de Internet.

**Principio rector:** el VPS actúa exclusivamente como intermediario de mensajería. No ejecuta lógica musical, no administra el estado interno de los pads y nunca es obligatorio para usar BGPads en red local.

### Objetivos y alcance del MVP

**Objetivos**
- Mantener intacto el control local directo (HTTP + WS) entre teléfono y BGPads Desktop, operativo sin Internet ni VPS.
- Incorporar control remoto a través de Internet mediante WSS Relay sin abrir puertos entrantes en el router ni configurar NAT.
- Reutilizar el protocolo de comunicación y la lógica musical existentes en `@bgpads/shared`.
- Proteger cada vínculo con emparejamiento temporal de un solo uso y autorización estricta por sesión.

**Fuera de alcance del MVP**
- Cuentas de usuario y autenticación centralizada.
- Emparejamiento permanente o dispositivos recordados.
- Escalado horizontal del Relay.
- Redis o PostgreSQL para persistencia de sesiones.
- Restauración de sesiones activas tras reiniciar el Relay.
- Rediseño o reemplazo del protocolo musical existente.

### Hallazgos de auditoría sobre el código real

Relevamiento previo del repositorio para alinear el diseño a la implementación existente:

- **Workspace recomendado:** crear `relay/` (`@bgpads/relay`) y agregarlo a `pnpm-workspace.yaml` para reutilizar tipos y validadores de `@bgpads/shared` sin duplicar contratos.
- **Protocolo real (`packages/shared/src/remote.ts`):** existen 14 comandos (`metronome.*` y `track.*`), `RemoteCommandRequest` / `RemoteCommandResponse` y `RemoteState` (sin campo `type` en el payload actual). BGPads **no tiene control de pitch**, por lo que las referencias a pitch del borrador se descartan.
- **Gating de sincronización en `desktop/src/renderer/src/hooks/useRemoteControl.ts`:** el renderer solo envía `remote-state-update` cuando `hasAuthenticatedClients` es verdadero (consultado vía `get-remote-clients` / `remote-clients-changed`). Por ello, `desktop/src/main/` debe introducir un **coordinador unificado de transportes** sobre `remoteControlServer.ts` (LAN) y el nuevo `relayClient.ts` (WSS) que:
  - unifique el listado de clientes (`transport: 'local' | 'relay'`),
  - realice fan-out de `RemoteState` a ambos transportes,
  - permita revocar sesiones desde Desktop y
  - reutilice el mismo `remoteCommandBridge.ts`.
- **Dependencias existentes:** `desktop/package.json` ya incluye `ws` (`^8.22.0`) y `@types/ws`; no requiere nuevas librerías WebSocket en Desktop.
- **Frecuencia de progreso y rate limiting:** `useRemoteControl.ts` publica progreso cada `100 ms` (`10 msg/s`) durante reproducción. El rate limiter del Relay debe tolerar esas ráfagas y `relayClient.ts` puede aplicar throttling adicional en WAN (ej. `200–250 ms`) aprovechando `remote/src/hooks/useInterpolatedPlayback.ts`.
- **Contenido mixto (HTTPS vs `ws://`):** cuando `@bgpads/remote` se sirve por HTTPS (Vercel), los navegadores bloquean `ws://`. El modo Relay opera nativamente sobre `wss://` (QR → `https://<remote-url>/?pair=<CODE>`, limpiando la query con `history.replaceState`), mientras que el modo local (`http://<lan>:17891` + `ws://`) permanece 100% independiente y offline.

### Arquitectura general y de transportes

```text
Teléfono (Browser / PWA)
  Frontend alojado en Vercel (HTTPS)
       │
       │ WSS :443
       ▼
VPS OVH
  Traefik 2.11 (terminación TLS)
       │
       ▼
  BGPads Relay (@bgpads/relay · Node.js + TS + ws, puerto interno 3000)
       ▲
       │ WSS :443 (conexión saliente iniciada por Desktop)
       │
BGPads Desktop (Electron)
  Relay Client + Coordinador de transportes
```

```text
Remote Communication
├── Transport Interface (remote/src/transports/types.ts)
│   ├── LocalTransport   ──► HTTP local + WebSocket (:17891, offline)
│   └── RelayTransport   ──► WSS + VPS Relay (Internet)
└── @bgpads/shared (Protocolo existente)
    ├── Track Commands (play, stop, update, setVolume, reorder, delete, addTonal)
    ├── Metronome Commands (toggle, setBpm, setTimeSignature, setBeatAccentLevels, setSubdivision, setPulseMode, setVolume)
    └── RemoteState / RemoteCommandRequest / RemoteCommandResponse
```

**Flujo de conexión y emparejamiento**
1. BGPads Desktop inicia y establece una conexión WSS saliente hacia el Relay, autenticándose como instancia desktop.
2. Desktop solicita un código temporal de emparejamiento al Relay (aleatorio criptográfico, un solo uso, expiración `120 s`).
3. Desktop muestra un QR (`https://<remote-url>/?pair=<CODE>`) y el código legible con cuenta regresiva.
4. El teléfono abre BGPads Remote, escanea el QR (o ingresa el código) y se conecta por WSS presentando el código.
5. El Relay valida existencia, vigencia y no reutilización del código, vincula teléfono y desktop, y emite una credencial de sesión limitada a ese par.
6. El Relay enruta sobres de transporte con el payload existente de `@bgpads/shared` únicamente entre extremos autorizados.
7. Ante desconexión o revocación desde Desktop, el Relay notifica el estado y limpia o invalida la sesión.

### Infraestructura del VPS

| Componente | Responsabilidad |
| --- | --- |
| Ubuntu 24.04 + Docker | Host de ejecución y aislamiento en contenedor |
| Traefik 2.11 | Proxy inverso, terminación TLS y certificados (puerto público `443`) |
| `@bgpads/relay` (Node.js + TS + `ws`) | Servidor WSS Relay en puerto interno configurable (ej. `3000`, no expuesto a Internet) |
| Memoria del proceso | Gestión de conexiones y sesiones del MVP |
| Redis / PostgreSQL | No requeridos en el MVP |

> **Nota previa al despliegue:** inspeccionar en el VPS el nombre real de la red Docker compartida con Traefik, labels vigentes y configuración de resolvers TLS. No asumir nombres por defecto.

### Requisitos mínimos de seguridad
- Código de emparejamiento generado con CSPRNG, de un solo uso y expiración a los `120 s`.
- Límite de intentos de emparejamiento y protección contra fuerza bruta / reutilización.
- Credencial de sesión criptográfica limitada a un único par teléfono ↔ desktop; revocable desde Desktop.
- Token de sesión mantenido **solo en memoria** en el navegador (evitar `localStorage`).
- Validación estructural de todos los mensajes recibidos y `maxPayload` explícito en `ws`.
- Rate limiting por conexión y por operación sensible (calibrado para no cortar el sync de progreso en reproducción).
- Aislamiento estricto en servidor: ignorar o rechazar cualquier `sessionId` / destino arbitrario enviado por el cliente.
- Contenedor con privilegios mínimos, secretos fuera del repositorio (`.env.example` limpio) y logs sin tokens ni credenciales.
- Al reiniciar el Relay se cierran conexiones e invalidan sesiones; los clientes deben reconectar y re-emparejarse.

### Estructura orientativa de `@bgpads/relay`

```text
relay/
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── package.json
├── tsconfig.json
└── src/
    ├── server.ts
    ├── config.ts
    ├── connections/
    │   ├── desktop-manager.ts
    │   ├── mobile-manager.ts
    │   └── session-manager.ts
    ├── pairing/
    │   └── pairing-manager.ts
    ├── relay/
    │   └── message-router.ts
    ├── security/
    │   ├── authentication.ts
    │   └── rate-limiter.ts
    └── protocol/
        └── message-validator.ts
```

### Plan de acción por sub-fases

#### 8.0 Auditoría y diseño de integración
- [x] Inspeccionar rama actual, workspaces (`desktop`, `remote`, `packages/shared`) y dependencias (`ws` ya disponible en Desktop).
- [x] Revisar protocolo real (`packages/shared/src/remote.ts`, `remoteProtocol.ts`, `remoteValidation.ts`) y confirmar ausencia de comandos de pitch.
- [x] Mapear puntos de integración en Electron (`remoteControlServer.ts`, `remoteCommandBridge.ts`, `index.ts`, `preload/index.ts`, `useRemoteControl.ts`, `RemoteConnectionPage.tsx`).
- [x] Mapear cliente web (`useRemoteConnection.ts`, `App.tsx`, `ConnectionScreen.tsx`) y restricción de contenido mixto HTTPS/Vercel.
- [x] Inspeccionar entorno real en VPS (`n8n-traefik_default`, `traefik:v2.11`, certresolver `myresolver`, subdominio `relay.kebu.dev` y frontend Vercel `https://bgpads.kebu.dev`).

#### 8.1 Contrato compartido y abstracción de transporte
- [x] Definir tipos, validadores y serializadores de sobres de transporte y mensajes de pairing/control Relay en `packages/shared/src/relay.ts` (re-exportado desde `packages/shared/src/index.ts`).
- [x] Agregar pruebas unitarias de validación en `packages/shared/src/relay.test.ts` (Vitest).
- [x] Definir interfaz común de transporte en `remote/src/transports/types.ts` y extraer `LocalTransport` (`remote/src/transports/localTransport.ts`) preservando el comportamiento actual.
- [x] Refactorizar `remote/src/hooks/useRemoteConnection.ts` para consumir la interfaz de transporte sin alterar el flujo LAN.
- [x] Verificar build de `@bgpads/shared`, `@bgpads/remote`, `@bgpads/desktop` y ausencia de regresiones en LAN.

#### 8.2 Servicio Relay Server (`@bgpads/relay`)
- [x] Agregar `relay/` a `pnpm-workspace.yaml` y crear esqueleto Node.js + TypeScript + `ws` dependiente de `@bgpads/shared`.
- [x] Implementar servidor HTTP con endpoint `/health` y servidor WebSocket con `maxPayload` configurable.
- [x] Implementar `desktop-manager.ts`, `mobile-manager.ts`, validación estructural (`message-validator.ts`) y rate limiting (`rate-limiter.ts`) tolerante a updates de progreso.
- [x] Implementar heartbeat (`ping`/`pong`), timeout de inactividad y limpieza periódica de conexiones huérfanas.

#### 8.3 Pairing y seguridad
- [x] Implementar `pairing-manager.ts` con códigos temporales CSPRNG (`120 s`, un solo uso, límite de intentos y limpieza automática de vencidos).
- [x] Implementar `session-manager.ts` y `authentication.ts` (emisión de credenciales de sesión, autenticación desktop, verificación y revocación).
- [x] Implementar `message-router.ts` garantizando aislamiento estricto por sesión y error explícito al móvil si el desktop se desconecta (sin colas ilimitadas).
- [x] Agregar tests automatizados de casos de abuso: código vencido, código reutilizado, fuerza bruta, spoofing de `sessionId`, exceso de tamaño/frecuencia y revocación.

#### 8.4 Desktop Relay Client y coordinador de transportes
- [x] Implementar `desktop/src/main/relayClient.ts` (conexión WSS saliente, autenticación, heartbeat, backoff exponencial con jitter, solicitud/renovación de código y throttling WAN opcional para progreso).
- [x] Implementar coordinador unificado en `desktop/src/main/` sobre `remoteControlServer.ts` (LAN) y `relayClient.ts` (Relay):
  - Listado unificado de clientes con `transport: 'local' | 'relay'`.
  - Fan-out de `RemoteState` hacia ambos transportes.
  - Despacho unificado hacia `remoteCommandBridge.ts`.
  - Revocación individual de sesiones locales o remotas.
- [x] Exponer estado/controles de Relay por IPC en `desktop/src/main/index.ts` y `desktop/src/preload/index.ts` (activar/desactivar, URL configurable, estado de conexión, código/QR, expiración).
- [x] Integrar modo **Internet (Relay)** en `desktop/src/renderer/src/pages/RemoteConnectionPage.tsx` junto a Wi-Fi LAN y Tailscale, mostrando QR (`https://<remote-url>/?pair=<CODE>&relay=<WSS_URL>`), código manual y cuenta regresiva.

#### 8.5 Frontend Relay Transport
- [x] Implementar `remote/src/transports/relayTransport.ts` cumpliendo la interfaz común de transporte.
- [x] Detectar parámetro `?pair=<CODE>` (y `?relay=<WSS_URL>` opcional) al iniciar en Vercel/HTTPS y limpiar la URL con `history.replaceState`.
- [x] Permitir ingreso manual del código de emparejamiento y mantener la credencial de sesión únicamente en memoria.
- [x] Manejar estados y errores claros (código inválido/expirado, desktop offline, sesión revocada, reconexión segura).

#### 8.6 Integración de modos (Local vs Relay)
- [x] Incorporar selección entre modo local y modo Relay en `remote/src/components/ConnectionScreen.tsx`, respetando el contexto (HTTP local vs HTTPS Vercel para evitar errores de mixed content).
- [x] Confirmar convivencia de clientes locales y remotos simultáneos sobre Desktop compartiendo exactamente la misma lógica musical (E2E verificado en iOS, Android y Windows).
- [x] Confirmar funcionamiento 100% offline del modo local con el Relay apagado o sin Internet (E2E verificado).

#### 8.7 Despliegue en VPS (Docker + Traefik)
- [x] Crear `relay/Dockerfile` (build multi-stage, usuario no-root, healthcheck).
- [x] Crear `relay/docker-compose.yml` conectado a la red externa verificada de Traefik 2.11 (puerto interno sin publicar al host, `restart: unless-stopped`, labels HTTPS/WSS).
- [x] Crear `relay/.env.example` sin secretos reales y documentar variables, DNS y comandos de operación (iniciar, detener, actualizar, logs y `/health`).
- [x] Desplegar en el VPS y validar certificado TLS (`TLS:0`), healthcheck (`healthy`, `HTTP:200`) y logs limpios (sin tokens ni credenciales).

#### 8.8 Validación y pruebas de aceptación
- [x] 1. Un desktop se conecta al Relay desde una red doméstica.
- [x] 2. Un teléfono se conecta desde una red diferente (datos móviles / otra Wi-Fi).
- [x] 3. El emparejamiento mediante QR funciona (y limpia `?pair=` de la URL).
- [x] 4. Los comandos de pads (`play`, `stop`, edición, reordenamiento, borrado, pad tonal) llegan y responden ACK real.
- [x] 5. Los cambios de volumen (por pad y metrónomo) funcionan.
- [x] 6. El metrónomo completo (toggle, BPM, compás, acentos, subdivisión, modo de pulso) funciona remotamente.
- [x] 7. Los estados del desktop (progreso, fade-out, carga, beat activo) se reflejan en el teléfono.
- [x] 8. Las desconexiones de cualquiera de los extremos se detectan y muestran correctamente.
- [x] 9. La reconexión funciona sin bloquear la UI.
- [x] 10. Un teléfono no puede controlar un desktop sin autorización.
- [x] 11. Un teléfono no puede acceder a otra sesión manipulando identificadores.
- [x] 12. Códigos vencidos (`> 120 s`) o ya consumidos no pueden reutilizarse.
- [x] 13. Límites de tamaño de payload y frecuencia de mensajes se aplican correctamente.
- [x] 14. El modo local sigue funcionando sin depender del Relay ni de Internet.
- [x] 15. El frontend funciona desde Safari en iOS y Chrome en Android.
- [x] 16. La comunicación WSS usa un certificado TLS válido gestionado por Traefik.
- [x] 17. El modo Relay también funciona con ambos dispositivos en la misma red.
- [x] 18. El Relay puede reiniciarse y recuperarse de forma controlada (limpiando sesiones y permitiendo re-emparejar).

#### 8.9 Pulido UX de conexión y código de 6 dígitos (`v4.1.0 – v4.1.3`)
- [x] Código de emparejamiento acortado a **6 dígitos numéricos** (`formatRelayPairingCode`, teclado numérico `482 913`) con límite **global** anti brute-force en `@bgpads/relay` (`RELAY_PAIRING_GLOBAL_MAX_ATTEMPTS=25`).
- [x] Simplificar modo Wi-Fi en Desktop y Remote: dejar solo selectores `iOS / macOS` y `Android / Windows` con nota informativa alternativa (sin botón duplicado ni bloque de fallback URL), movidos en Desktop a la fila de **Copiar URL**.
- [x] Reordenar redes en Desktop a **Misma red (Wi-Fi) → Desde Internet → Tailscale (VPN)** sin saltos de layout, fijar defaults oficiales (`wss://relay.kebu.dev`, `https://bgpads.kebu.dev`) y omitir PIN en Tailscale (`100.64.0.0/10`).
- [x] En Remote: eliminar selector dual/banner amarillo de mixed-content, agregar switch discreto `HTTP ↔ HTTPS` (con nota de PWA), eliminar scrollbar interno de la card de inicio.
- [x] Modo Relay abierto por defecto (sin input de `Desktop Auth Token` ni `remoteRelayHint` en Desktop) y apagado automático por inactividad tras `5 min` sin sesiones ni código vigente.

### Criterios de trabajo incremental
- Trabajar sub-fase por sub-fase con cambios pequeños, verificables y commits incrementales.
- No avanzar a la siguiente sub-fase sin validar build/tests de la anterior.
- Presentar los archivos a modificar antes de editar y no sobrescribir lógica existente sin comprenderla.
- Documentar cualquier desviación respecto al diseño de esta etapa.

---

## Etapa 9 — Servidor Relay propio y opciones avanzadas

> **Estado:** 🟡 Planificada · **Versión objetivo:** `v4.x+` · **Prioridad:** P4 · Muy baja
> Permite configurar opcionalmente un servidor WSS Relay y URL de app remota propios para escenarios de self-hosting sin afectar los defaults de `kebu.dev`.

### 9.1 Configuración avanzada opcional (self-hosting)
- [ ] Agregar sección colapsable "Configuración avanzada (servidor propio)" en `RemoteConnectionPage.tsx` para editar `Relay URL`, `Remote App URL` y `RELAY_DESKTOP_AUTH_TOKEN` opcional cuando un usuario despliegue su propio Relay privado.
- [ ] Permitir override equivalente de URL del Relay en `@bgpads/remote` (sin ensuciar el flujo principal).

---

## Etapa 10 — Guía e información de Control Remoto

> **Estado:** ✅ Completada · **Versión:** `v4.2.0` · **Prioridad:** P3 · Baja
> Centraliza las explicaciones técnicas y guías de uso de Control Remoto (Wi-Fi LAN, Internet WSS cifrado, Tailscale, PWA y solución de problemas) en una pantalla dedicada para mantener limpia la vista principal de conexión.

### 10.1 Pantalla de guía accesible desde el menú `Ayuda` / `Help`
- [x] Agregar opción **"Guía de Control Remoto"** en el menú superior `Ayuda` (`Help`) de Desktop (`desktop/src/main/index.ts`, `preload`, `SubpageShell.tsx`, `App.tsx` y acceso directo en `RemoteConnectionPage.tsx`).
- [x] Documentar cómo funciona cada modo (**Misma red Wi-Fi**, **Desde Internet** con relay WSS cifrado sin abrir puertos, **Tailscale VPN**), comportamiento de PWA instalada en iOS/Android y solución de problemas comunes (mDNS `.local`, firewall, código de 6 dígitos, auto-apagado `5 min` y revocación de dispositivos).

---

## Cómo agregar una nueva etapa

Copiar y pegar este bloque al final del documento (antes de esta sección), reemplazar `N` por el siguiente número correlativo y agregar su fila en [Índice de etapas](#índice-de-etapas):

```markdown
## Etapa N — Título breve de la etapa

> **Estado:** 🟡 Planificada · **Versión objetivo:** `vX.Y.Z` · **Prioridad:** P1 · Alta
> Resumen en una línea del problema que resuelve o valor que aporta.

### N.1 Primera sub-etapa o bloque funcional
- [ ] Tarea concreta y verificable (indicar archivos o paquetes involucrados).
- [ ] Verificación / prueba de aceptación.

### N.2 Segunda sub-etapa o bloque funcional
- [ ] Tarea concreta y verificable.
```

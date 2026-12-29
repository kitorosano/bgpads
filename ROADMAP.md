# ROADMAP — BGPads

Registro vivo de funcionalidades implementadas, trabajo en progreso, deuda técnica y mejoras planificadas para el monorepo BGPads (`@bgpads/desktop`, `@bgpads/remote`, `@bgpads/shared`).

---

## Implementado

### Arquitectura y paquete compartido
- [x] Monorepo configurado con `pnpm workspaces` (`desktop`, `remote`, `packages/shared`).
- [x] Paquete `@bgpads/shared` con constantes, tipos y utilidades de validación centralizadas (`audio.ts`, `tonalPad.ts`, `validation.ts`).
- [x] Tipos, validadores y serializadores del protocolo remoto (`RemoteState`, `RemoteCommand`, `RemoteCommandRequest`, `RemoteCommandResponse`).

### Motor de audio y reproducción (Desktop)
- [x] Motor de audio basado en Web Audio API (`AudioEngine.ts`) con caché de buffers (`AudioBufferCache.ts`) y precarga asíncrona por pista.
- [x] Crossfade automático entre pads y fade-out suave al detener (duración configurable).
- [x] Control de volumen independiente por pad (hasta 300%).
- [x] Selección de dispositivo de salida de audio independiente para pads y metrónomo.
- [x] Seguimiento de progreso de reproducción (`playbackProgress`, `currentTime`, `duration`) y estado de fade-out.
- [x] Resultado real de reproducción (`AudioPlayResult`: `played`, `stopped`, `superseded` o error) sin rechazos no capturados en la UI.

### Gestión de pads y setlist (Desktop)
- [x] Pads de archivos de audio locales (MP3).
- [x] Banco de pads tonales configurable con validación periódica y resolución de rutas por tonalidad.
- [x] Reordenamiento por drag & drop y edición mediante menú contextual (nombre, color, volumen, BPM, compás, cambio de archivo, borrado).
- [x] Atajos de teclado automáticos por posición y personalizados por pad.
- [x] Importación y exportación de setlists/pistas en JSON.
- [x] Protección de pads activos (en reproducción o en fade-out) frente a eliminación/limpieza.
- [x] Persistencia automática de configuración y estado de ventana.

### Metrónomo (Desktop)
- [x] Scheduler de precisión con Web Audio API.
- [x] BPM y compás configurables por pad con persistencia del último tempo activo.
- [x] Acentos interactivos y personalización de frecuencia, decaimiento, armónicos y volumen (normal y acentuado).

### Interfaz y experiencia (Desktop)
- [x] Navegación integrada en una sola ventana principal (Pads, Preferencias, Conexión Remota y Acerca de) manteniendo audio, metrónomo y control remoto activos.
- [x] Soporte de temas claro y oscuro alineados con `design.md`.
- [x] Internacionalización completa en Español e Inglés.

### Control Remoto — Servidor y protocolo IPC (Desktop)
- [x] Servidor HTTP + WebSocket integrado en puerto `17891` que sirve el bundle de `@bgpads/remote`.
- [x] Descubrimiento de red LAN y generación de código QR / payload de conexión.
- [x] Sincronización de `RemoteState` hacia clientes conectados con throttling de 100 ms para progreso y envío inmediato ante cambios relevantes.
- [x] Protocolo Request/Response con `requestId` en `remoteControlServer.ts`: respuesta ACK/Error enviada únicamente al cliente emisor.
- [x] Puente IPC en proceso main (`remoteCommandBridge.ts`) con seguimiento de solicitudes pendientes, detección de `requestId` duplicado, timeouts (`REMOTE_COMMAND_TIMEOUT_MS = 10000`) y cancelación ordenada ante cierre/recarga/caída del renderer o `before-quit`.
- [x] Exposición de canales `onRemoteCommandRequest` y `sendRemoteCommandResponse` en preload.
- [x] Ejecución real y asíncrona en renderer (`useRemoteControl.ts`, `MainPage.tsx`, `usePlaybackActions.ts`) devolviendo ACK solo tras completar la operación o errores estructurados (`DESKTOP_NOT_READY`, `TRACK_NOT_FOUND`, `PLAYBACK_FAILED`, `PLAYBACK_SUPERSEDED`, `INVALID_TRACK_CHANGES`, `INVALID_REORDER`, `TRACK_ACTIVE`, `TONAL_BANK_NOT_CONFIGURED`, `TONAL_BANK_CHANGED`, `TONAL_KEY_UNAVAILABLE`, `TONAL_BANK_VALIDATION_FAILED`, `COMMAND_FAILED`).

### Control Remoto — App Web (`@bgpads/remote`)
- [x] Autoconexión en red LAN y pantalla de conexión manual con guardado del último host.
- [x] Ciclo de vida WebSocket con timeout de conexión y reconexión automática con backoff exponencial.
- [x] Screen Wake Lock durante sesión conectada y feedback háptico.
- [x] Visualización de reproducción, progreso interpolado, fade-out y beat del metrónomo.
- [x] Controles de reproducción (play/stop/metrónomo) y modo edición (editar, eliminar, reordenar táctil, agregar pad tonal).

---

## Fases completadas

### Fase 1 — Protocolo y confiabilidad (P0 · Crítica)
> Cierra el trabajo ya iniciado en Desktop y elimina el protocolo legacy.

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

### Fase 2 — Conectividad y UX en vivo (P1 · Alta)
> Mejora directa para usar BGPads Remote en escenario/ensayo.

- [x] Rediseñar la sección de conexión remota en Desktop:
  - Permitir elegir el dispositivo objetivo (**iOS** vs **Android**) para mostrar las opciones de conexión compatibles en cada plataforma.
  - Permitir elegir el tipo de red (**Wi-Fi LAN** vs **Tailscale**) antes de exponer QR, IP o URL con puerto.
- [x] Mejorar la accesibilidad y tamaño del botón de metrónomo en `@bgpads/remote`: convertirlo en un botón redondo flotante que emerja desde la parte inferior al alcance del pulgar.
- [x] Rediseñar la UI del modal de edición de pad (`PadEditor`) en `@bgpads/remote` para mejorar legibilidad y uso táctil en móvil.

---

### Fase 3 — Motor musical del Metrónomo (P1 · Alta)
> Corrección musical de fondo antes de exponer controles avanzados en Remote.

- [x] Investigar cómo gestionan los compases otros metrónomos de referencia y mejorar la lógica musical de BGPads según el compás ingresado (más allá de sumar beats o cambiar la velocidad):
  - Diferenciar compases simples (`2/4`, `3/4`, `4/4`) y compuestos (`6/8`, `9/8`, `12/8`) con agrupación real de pulsos.
  - Definir comportamiento correcto del BPM según figura/unidad de pulso y denominador del compás.
  - Incorporar subdivisiones y jerarquía de acentos (fuerte, secundario, débil) acordes al compás.
- [x] Control de metrónomo (BPM, compás, acentos) y ajuste rápido de volumen en vivo desde Remote.

---

### Fase 4 — Rediseño UI/UX Desktop (P2 · Media)
> Recupera la dirección visual de `design.md` y simplifica la navegación en una sola ventana.

- [x] Navegación integrada en la ventana principal: hacer que las opciones del menú (`Preferencias`, `Control Remoto`, `Ayuda` / `Acerca de`) reemplacen el contenido de la ventana principal en lugar de abrir ventanas auxiliares separadas.
- [x] Retomar e implementar el rediseño visual de Desktop postergado por el desarrollo de Remote (referencia `design.md`: tonal layering, regla no-line, superficies glass/gradiente, tipografía Space Grotesk + Inter, pads/sliders/botones estilo hardware y pulido visual general).
- [x] Mejorar la UX/UI del FAB (`AddPadFab`) para agregar un pad tonal o un archivo de audio.

---

### Fase 5 — Higiene y estabilización (P2 · Media)
> Limpieza técnica y preparación para configuración productiva.

- [x] Restaurar `CONFIG_FILE_NAME` a `'bgpads-config.json'` con migración segura del archivo `bgpads-config-test.json` → `bgpads-config.json`.
- [x] Limpiar archivos residuales (`src/renderer/src/components/TonalPadPicker.tsx`, `preview_metronome.html`) y corregir rutas de imágenes en `README.md`.

---

### Fase 6 — Expansión y distribución (P3 · Baja)
> Evolución posterior del producto, seguridad y empaquetado.

- [x] Gestión de clientes conectados desde Desktop y seguridad/aprobación opcional en LAN (PIN o autorización).
- [x] PWA instalable completa en `@bgpads/remote` (manifest, iconos y app shell offline).
- [x] Soporte de formatos de audio adicionales (WAV, OGG, FLAC, M4A) y opción de loop por pad.
- [x] Pipeline de releases automatizado y auto-actualizaciones con `electron-updater`.

---

## Mejoras implementadas (Post-v3.0.0)

### Migración de configuración legacy (v1.2.0 → v3.0.0)
- [x] Normalizar y migrar automáticamente el esquema de `tracks[]` desde `bgpads-config.json` de **v1.2.0** al formato actual (con backup previo antes de sobrescribir):
  - `file: string` → `source: { type: 'file', path: string }`.
  - Agregar `keybindingMode` por defecto (`'custom'` si tenía atajo asignado, `'auto'` en caso contrario).
  - Completar `bpm` y `timeSignature` cuando falten usando los valores por defecto configurados.

### Setlists portables y archivos faltantes (estilo OBS)
- [x] Detectar archivos de audio inexistentes/no encontrados al importar un setlist (o al cargar pads) desde otro equipo, usuario o estructura de carpetas.
- [x] Mostrar un modal/asistente de **archivos faltantes** (similar a OBS) listando cada pad afectado y su ruta original, sin romper ni bloquear la aplicación.
- [x] Permitir **reemplazar / relocalizar** cada archivo faltante manualmente desde el selector de archivos (y opcionalmente buscar/reemapear por carpeta base o nombre de archivo) antes de completar la carga del pad.

### Remote — Onboarding, conexión manual y desconexión
- [x] Mejorar la pantalla inicial de `@bgpads/remote` cuando no logra reconectarse o es la primera vez que ingresa:
  - Incluir onboarding inicial explicando cómo funciona la app y guiando al usuario a abrir la sección de conexión remota en Desktop.
  - Permitir elegir según sistema operativo (**iOS** / **Android**) entre ingresar la **IP** o el **nombre del equipo** (`.local`) para conectarse.
- [x] Agregar opción de **desconexión manual** en `@bgpads/remote` una vez establecida la conexión, con diálogo de confirmación previo antes de desconectarse/volver a la pantalla de conexión.

### Rendimiento y consumo de recursos (Desktop / Electron)
- [x] Auditar y optimizar el uso de CPU y memoria de la aplicación de escritorio más allá de la precarga de audio (reducir overhead típico de Electron en idle, renders/animaciones continuas, timers, IPC y ciclo de vida de recursos; incluye Web Worker para el scheduler de 25 ms del metrónomo).

### Dispositivos de salida de audio y hot-plug (Desktop)
- [x] Corregir sincronización y hot-plug de dispositivos de salida (`tracksOutputDeviceId` / `metronomeOutputDeviceId`) cuando se conectan después de iniciar la app:
  - Escuchar `devicechange` globalmente (no solo en `SettingsPage`), re-enumerar dispositivos y re-aplicar el ruteo automáticamente al conectar o desconectar hardware.
  - Guardar metadatos de respaldo (`label`) junto al `deviceId` para recuperar el dispositivo si Chromium le asigna un nuevo ID al reconectarse.
  - Reciclar/recrear el `AudioContext` (conservando `AudioBufferCache` y re-conectando el grafo) o migrar el sink con fallback robusto (`new AudioContext({ sinkId })`) cuando `setSinkId()` falle o quede desincronizado.
  - Mostrar en `SettingsPage` el estado real del dispositivo configurado (conectado vs. desconectado / usando salida por defecto temporalmente) en lugar de ocultar silenciosamente el ID guardado.

# ROADMAP — BGPads

Registro vivo de funcionalidades implementadas, trabajo en progreso, deuda técnica y mejoras planificadas para el monorepo BGPads (`@bgpads/desktop`, `@bgpads/remote`, `@bgpads/shared`).

---

## Implementado

### Arquitectura y paquete compartido
- [x] Monorepo configurado con `pnpm workspaces` (`desktop`, `remote`, `packages/shared`).
- [x] Paquete `@bgpads/shared` con constantes, tipos y utilidades de validación centralizadas (`audio.ts`, `tonalPad.ts`, `validation.ts`).
- [x] Tipos, validadores y serializadores del protocolo remoto (`RemoteState`, `RemoteCommand`, `RemoteCommandRequest`, `RemoteCommandResponse`).
- [x] Suite de tests unitarios con Vitest en `@bgpads/shared` para validación base y protocolo remoto (`validation.test.ts`, `remoteValidation.test.ts`).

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
- [x] Ventanas auxiliares dedicadas: Preferencias, Acerca de y Conexión Remota.
- [x] Soporte de temas claro y oscuro.
- [x] Internacionalización completa en Español e Inglés.

### Control Remoto — Servidor y protocolo IPC (Desktop)
- [x] Servidor HTTP + WebSocket integrado en puerto `17891` que sirve el bundle de `@bgpads/remote`.
- [x] Descubrimiento de red LAN y generación de código QR / payload de conexión.
- [x] Sincronización de `RemoteState` hacia clientes conectados con throttling de 100 ms para progreso y envío inmediato ante cambios relevantes.
- [x] Protocolo Request/Response con `requestId` en `remoteControlServer.ts`: respuesta ACK/Error enviada únicamente al cliente emisor.
- [x] Puente IPC en proceso main (`remoteCommandBridge.ts`) con seguimiento de solicitudes pendientes, detección de `requestId` duplicado, timeouts (`REMOTE_COMMAND_TIMEOUT_MS = 10000`) y cancelación ordenada ante cierre/recarga/caída del renderer o `before-quit`.
- [x] Exposición de canales `onRemoteCommandRequest` y `sendRemoteCommandResponse` en preload.
- [x] Ejecución real y asíncrona en renderer (`useRemoteControl.ts`, `MainPage.tsx`, `usePlaybackActions.ts`) devolviendo ACK solo tras completar la operación o errores estructurados (`DESKTOP_NOT_READY`, `TRACK_NOT_FOUND`, `PLAYBACK_FAILED`, `PLAYBACK_SUPERSEDED`, `INVALID_TRACK_CHANGES`, `INVALID_REORDER`, `TRACK_ACTIVE`, `TONAL_BANK_NOT_CONFIGURED`, `TONAL_BANK_CHANGED`, `TONAL_KEY_UNAVAILABLE`, `TONAL_BANK_VALIDATION_FAILED`, `COMMAND_FAILED`).
- [x] Compatibilidad temporal con comandos legacy sin `requestId`.

### Control Remoto — App Web (`@bgpads/remote`)
- [x] Autoconexión en red LAN y pantalla de conexión manual con guardado del último host.
- [x] Ciclo de vida WebSocket con timeout de conexión y reconexión automática con backoff exponencial.
- [x] Screen Wake Lock durante sesión conectada y feedback háptico.
- [x] Visualización de reproducción, progreso interpolado, fade-out y beat del metrónomo.
- [x] Controles de reproducción (play/stop/metrónomo) y modo edición (editar, eliminar, reordenar táctil, agregar pad tonal).

---

## En progreso / Próximo paso inmediato

- [ ] Adaptar `@bgpads/remote` (`useRemoteConnection.ts`) al protocolo Request/Response:
  - Generar `requestId` único por comando.
  - Registrar solicitudes pendientes con timeout en cliente.
  - Parsear y resolver `RemoteCommandResponse` (distinguir mensajes `RemoteState` vs `RemoteCommandResponse`).
- [ ] Actualizar la UI de `@bgpads/remote` para reflejar confirmaciones reales:
  - Estados de carga/pendiente en botones y formularios.
  - Feedback visual claro ante errores (`error.code` / `error.message`).
  - No cerrar `PadEditor` ni `TonalPadPicker` hasta recibir ACK exitoso.
- [ ] Retirar la compatibilidad temporal con comandos legacy sin `requestId` (main, preload, renderer y `remoteControlServer.ts`) una vez migrado `@bgpads/remote`.

---

## Deuda técnica y calidad

- [ ] Agregar tests unitarios en `@bgpads/shared` para `isRemoteCommandRequest`, `isRemoteCommandResponse` y helpers de `remoteProtocol.ts`.
- [ ] Agregar validador dedicado para `beatAccents` (`isValidBeatAccents`) y reutilizar `isValidObject` / `isValidText` en `isRemoteCommandResponse`.
- [ ] Agregar tests unitarios en `@bgpads/desktop` para `remoteCommandBridge.ts`, `remoteControlServer.ts` y `trackUtils.ts`.
- [ ] Agregar tests unitarios en `@bgpads/remote` para `useRemoteConnection.ts` (solicitudes pendientes, timeouts y reconexión).
- [ ] Restaurar `CONFIG_FILE_NAME` a `'bgpads-config.json'` con migración segura del formato de configuración.
- [ ] Limpiar archivos residuales (`src/renderer/src/components/TonalPadPicker.tsx`, `preview_metronome.html`) y corregir rutas de imágenes en `README.md`.

---

## Funcionalidades futuras

- [ ] Control de metrónomo (BPM, compás, acentos) y ajuste rápido de volumen en vivo desde Remote.
- [ ] Gestión de clientes conectados desde Desktop y seguridad/aprobación opcional en LAN (PIN o autorización).
- [ ] PWA instalable completa en `@bgpads/remote` (manifest, iconos y app shell offline).
- [ ] Soporte de formatos de audio adicionales (WAV, OGG, FLAC, M4A) y opción de loop por pad.
- [ ] Pipeline de releases automatizado y auto-actualizaciones con `electron-updater`.

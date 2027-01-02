# Changelog

Todos los cambios notables de **BGPads** (`@bgpads/desktop`, `@bgpads/remote`, `@bgpads/shared`, `@bgpads/relay`) se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado sigue [Semantic Versioning](https://semver.org/lang/es/) (`x.y.z`):
- **`x` (major)**: cambios incompatibles (protocolo, esquema, arquitectura o rediseño mayor).
- **`y` (minor)**: nuevas funcionalidades compatibles hacia atrás.
- **`z` (patch/fix)**: correcciones de bugs, ajustes visuales/build y mejoras menores.

> **Convención de monorepo:** los paquetes comparten versión unificada (`@bgpads/shared`, `@bgpads/remote` y `@bgpads/desktop` se empaquetan en un único release en `.github/workflows/release.yml`, disparado por tags `v*`; `@bgpads/relay` se despliega en contenedor Docker independiente). Cada entrada lleva un prefijo de alcance (`desktop`, `remote`, `shared`, `relay`, `build`, `docs`).

---

## [Unreleased]

---

## [4.2.3] - 2027-01-02

### Corregido
- **remote**: en orientación horizontal (`landscape`), fijado el ancho idéntico de `.app__action-rail` entre modo normal y modo edición (`--landscape-rail-size`) para eliminar el salto de `PadGrid` en iOS, y extendido el botón **Agregar pad tonal** al 100% del alto de la columna derecha.

---

## [4.2.2] - 2027-01-02

### Cambiado
- **remote**: en orientación horizontal (`landscape`), el botón **Agregar pad tonal** en modo edición también se ubica en el rail lateral derecho (`.app__action-rail`), maximizando la altura vertical de `PadGrid` sin afectar `portrait`.

---

## [4.2.1] - 2027-01-02

### Cambiado
- **remote**: en orientación horizontal (`landscape`), el botón de metrónomo (`MetronomeFab`) se reubica en un rail lateral derecho más amplio (`clamp(4.5rem, 20dvh, 5.5rem)`) y libera la altura vertical completa para `PadGrid` sin afectar vertical (`portrait`) ni modo edición.

---

## [4.2.0] - 2026-12-29

Implementación de **Etapa 10 — Guía e información de Control Remoto** (`Ayuda` / `Help`).

### Agregado
- **desktop**: nueva pantalla `RemoteGuidePage` (ES/EN, tema claro/oscuro) accesible desde el menú superior **Ayuda → Guía de Control Remoto**, la barra de subpáginas y el botón **Guía** en Control Remoto. Incluye resumen de los 3 modos (**Misma red Wi-Fi**, **Desde Internet WSS**, **Tailscale VPN**), pasos de instalación PWA en iOS/Android con nota de origen HTTPS vs HTTP y acordeón de solución de problemas frecuentes.

### Cambiado
- **docs**: **Etapa 10** marcada como completada y **Etapa 9** (Servidor Relay propio) bajada a prioridad `P4 · Muy baja` en `ROADMAP.md`.

---

## [4.1.3] - 2026-12-29

### Agregado
- **desktop**: apagado automático por inactividad de la conexión WSS Relay (`5 min` sin dispositivos conectados ni código de emparejamiento activo/pendiente), actualizando y persistiendo `relayConfig.enabled = false` en `bgpads-config.json` vía `onAutoDisabled`.

---

## [4.1.2] - 2026-12-29

### Cambiado
- **desktop / remote**: actualizadas las etiquetas del selector de dispositivo de `iOS` / `Android` a `iOS / macOS` y `Android / Windows` (y sus textos de ayuda en ES/EN) para dejar claro que clientes de escritorio también pueden conectarse por el mismo flujo.

---

## [4.1.1] - 2026-12-29

Ajustes de UX en Control Remoto (Desktop), exención de PIN para Tailscale y modo Relay público sin fricción de token.

### Cambiado
- **desktop**: en Control Remoto, la fila superior mantiene fijo el selector de 3 redes sin saltos de layout; el selector `iOS` / `Android` pasa a la misma fila que **Copiar URL** y se muestra únicamente en **Misma red (Wi-Fi)**.
- **desktop**: la tarjeta de **Seguridad LAN (PIN)** se oculta en **Tailscale (VPN)** y `remoteControlServer.ts` exime automáticamente de PIN a conexiones desde el rango Tailscale (`100.64.0.0/10`, `isTailscaleAddress`).
- **desktop**: eliminados el input de `Desktop Auth Token` y el texto explicativo `remoteRelayHint` de la pestaña **Desde Internet** para un flujo directo de 1 click.
- **relay**: `deploy.sh` deja `RELAY_DESKTOP_AUTH_TOKEN=` vacío por defecto (el token sigue soportado como opción para self-hosting en Etapa 9).
- **docs**: agregada **Etapa 10 — Guía e información de Control Remoto** (menú `Ayuda` / `Help`) y actualizado el alcance de Etapa 9 en `ROADMAP.md`.

---

## [4.1.0] - 2026-12-29

Pulido de UX en conexión remota (Desktop y Remote), defaults oficiales en `kebu.dev` y código de emparejamiento numérico de 6 dígitos con protección global contra fuerza bruta (`8.9`).

### Agregado
- **shared**: constantes `RELAY_DEFAULT_URL` (`wss://relay.kebu.dev`), `RELAY_DEFAULT_REMOTE_APP_URL` (`https://bgpads.kebu.dev`) y helper `formatRelayPairingCode`.
- **relay**: tope global anti fuerza bruta distribuida (`RELAY_PAIRING_GLOBAL_MAX_ATTEMPTS=25`) en `PairingManager` y test de integración con múltiples IPs.
- **remote**: enlace discreto para cambiar entre modo local (`http://`) e Internet (`https://bgpads.kebu.dev`) con aviso breve sobre comportamiento en PWA instalada.

### Cambiado
- **shared / relay**: código de emparejamiento acortado de 8 caracteres alfanuméricos a **6 dígitos numéricos** (mostrado como `482 913`, teclado numérico).
- **desktop**: orden de redes en Conexión Remota actualizado a **Misma red (Wi-Fi) → Desde Internet → Tailscale (VPN)**; modo Wi-Fi simplificado (solo `iOS` / `Android` con nota informativa alternativa, sin botón duplicado ni bloque de fallback URL); modo Internet simplificado con defaults fijos de `kebu.dev` sin inputs redundantes de URLs; QR limpio `?pair=<CODE>`.
- **remote**: pantalla de inicio simplificada sin selector dual ni banner amarillo de *mixed content*, sin input de URL del Relay, sin scrollbar interno dentro de la card y con inferencia automática IP / `.local`.
- **docs**: agregada sub-fase `8.9` y nueva **Etapa 9** (Servidor Relay propio y opciones avanzadas) en `ROADMAP.md`.

---

## [4.0.0] - 2026-12-29

Implementación de la **Etapa 8 — Control Remoto vía Internet (WSS Relay)** (`feat/wss-relay`). Salto **major** por la incorporación del nuevo paquete `@bgpads/relay`, el contrato de transporte WSS, la abstracción `RemoteTransport` en `@bgpads/remote` y el coordinador unificado LAN/Relay en `@bgpads/desktop`.

### Agregado
- **shared**: nuevo contrato `relay.ts` (constantes, tipos discriminados `relay.*`, validadores estrictos con rechazo de spoofing, límite UTF-8 de payload `65_536` bytes, parse/serialize helpers), tipo `RemoteTransportType` en `remote.ts` y 144 tests unitarios (`215e9a2`).
- **relay**: nuevo workspace `@bgpads/relay` (Node.js + TypeScript + `ws`) con endpoint `/health`, pairing CSPRNG de un solo uso (`120 s`), sesiones aisladas en memoria, validación timing-safe de token Desktop, rate limiting, heartbeat, logs con redacción de secretos, 14 tests de integración WebSocket reales, `Dockerfile` multi-stage no-root, `docker-compose.yml` para Traefik 2.11 y script idempotente `deploy.sh` desplegado en `https://relay.kebu.dev` (`28b071d`).
- **desktop**: cliente WSS saliente `relayClient.ts` (reconexión exponencial con jitter, heartbeat, throttling WAN de progreso a `250 ms`), coordinador unificado `remoteTransportCoordinator.ts` sobre LAN y Relay, scoping de `requestId` en `remoteCommandBridge.ts`, protección IPC de `relayConfig`/`desktopAuthToken` y modo **Internet (Relay)** con QR (`?pair=&relay=`), código manual, cuenta regresiva y revocación de sesiones en `RemoteConnectionPage` (`56e01ad`).
- **remote**: abstracción `RemoteTransport`, extracción de `LocalTransport` y nuevo `RelayTransport` (token de sesión estrictamente en memoria, lectura `?pair=`/`?relay=` con limpieza vía `history.replaceState`, validación WSS sin credenciales embebidas), selector de modo Local vs Relay con aviso de contenido mixto bajo HTTPS y banner de estado offline del Desktop (`fd35051`).

### Cambiado
- **docs**: `ROADMAP.md` reorganizado en etapas numeradas (`Etapa 0–8`) con plantilla extensible e integración/seguimiento completo de Etapa 8 (`8.0–8.7` completadas; E2E `8.8` pendiente) (`1fb0728`, `f33c43c`).
- **build**: agregado `.dockerignore` en raíz, regla `*.sh text eol=lf` en `.gitattributes` y `relay/` en `pnpm-workspace.yaml` (`28b071d`).
- **build**: versión unificada de los paquetes del monorepo actualizada a `4.0.0` y rama por defecto de `relay/deploy.sh` cambiada a `main`.

---

## [3.1.0] - 2026-12-29

Cambios integrados en `main` después de la release `3.0.0` (PR #9 y PR #10).

### Agregado
- **shared / desktop**: migración automática del esquema legacy `bgpads-config.json` (v1.2.0 → v3.0.0) con respaldo previo antes de sobrescribir (`29bc176`).
- **desktop**: normalización de setlists portables y modal estilo OBS para relocalizar archivos de audio faltantes (`fdde2eb`).
- **desktop**: visibilidad de pads tonales no disponibles y sincronización del estado de precarga hacia Remote (`e002f80`).
- **shared**: campo opcional `loadingTrackIds` en el contrato y validadores de `RemoteState` (`2483dd3`).
- **remote**: pantalla de onboarding, conexión manual por IP o `.local` según SO (iOS/Android) y confirmación previa al desconectar (`806614c`).
- **remote**: indicador visual del estado de precarga reportado por Desktop (`e1fc9ce`).

### Cambiado
- **desktop**: color de la marca de tiempo de reproducción sincronizado con el color del pad activo (`a6e1cfc`).
- **remote**: color de la barra de fade-out sincronizado con el color del pad activo (`e1fc9ce`).
- **docs**: marcadas como completadas las mejoras post-v3.0.0 en `ROADMAP.md` (`2e032e3`).
- **build**: agregada skill local `graphify` y entrada `graphify-out` en `.gitignore` (`12808d8`).

### Rendimiento
- **desktop**: optimización de renderizado, IPC e I/O, y Web Worker dedicado para el scheduler de 25 ms del metrónomo (`8f2b088`).

### Corregido
- **desktop**: reemplazo de íconos por defecto de Electron por el logo de BGPads en los artefactos de build (`5035395`).
- **desktop**: sincronización y recuperación hot-plug de dispositivos de salida de audio (`devicechange` global, respaldo por `label`, recreación de `AudioContext`) (`8f2b088`).
- **build**: versión `pnpm@10.33.0` fijada en `package.json`/CI y `pnpm-lock.yaml` sincronizado para Vercel (`1961a17`).

---

## [3.0.0] - 2026-12-28

Cierre de las Fases 1–6 del roadmap (PR #8). Salto **major** por eliminación del protocolo remoto legacy sin `requestId`, nuevo motor musical de metrónomo, navegación de ventana única y unificación de versiones del monorepo.

### Agregado
- **shared / desktop / remote**: protocolo Request/Response con `requestId`, puente IPC con ACK/errores estructurados y timeouts, y confirmación real en UI remota (`7c05b3d`, `3111878`, `4abac75`, `3aa5f11`).
- **shared / desktop / remote**: motor musical del metrónomo (compases simples y compuestos, subdivisiones y jerarquía de acentos) y controles en vivo desde Remote (`d5f4242`, `cb5ab4e`, `01847d0`).
- **shared / desktop / remote**: gestión de clientes conectados y autenticación opcional por PIN en LAN, con pantalla de desbloqueo y manejo de desconexión del host en Remote (`ac776e5`, `e716c90`, `d30866c`, `9cf2175`).
- **desktop**: soporte multi-formato de audio (WAV, OGG, FLAC, M4A) y reproducción en loop por pad (`81b100c`, `9a2ab9a`).
- **desktop**: rediseño de conexión remota con selector de dispositivo (**iOS** / **Android**) y tipo de red (**Wi-Fi LAN** / **Tailscale**) (`9ac5681`).
- **desktop**: navegación integrada en una sola ventana (Pads, Preferencias, Conexión Remota, Acerca de), rediseño visual alineado con `design.md` y UX mejorada del `AddPadFab` (`9a2ab9a`).
- **desktop / build**: auto-updater (`electron-updater`) integrado y pipeline automatizado de releases multiplataforma (Windows/macOS/Linux) en GitHub Actions (`ad44138`, `3b8a93b`).
- **remote**: PWA instalable con manifest, íconos y service worker offline (`893d50f`).
- **remote**: rediseño móvil con tokens unificados, botón flotante `MetronomeFab` y modal `PadEditor` (`ea9cd9a`).
- **docs**: creación y priorización por fases de `ROADMAP.md` (`139626e`, `3c079cb`, `6ef9114`).

### Cambiado
- **desktop**: restaurado `CONFIG_FILE_NAME` a `bgpads-config.json` con migración segura desde archivo de prueba y limpieza de archivos residuales (`e6b786c`).
- **desktop**: color del texto de estado fading sincronizado con el color del pad activo (`624262a`).
- **desktop**: soporte de `Content-Type` para `.webmanifest` en el servidor remoto (`539a932`).
- **shared**: agregado validador `isValidBeatAccents` y unificación de validadores del protocolo remoto (`cc7e2f0`).
- **build**: unificación de la versión de todos los paquetes del workspace en `3.0.0` (`2d4fbe9`).

### Corregido
- **desktop**: preservación de `remoteSecurity` al guardar configuración (`5e23795`).
- **desktop**: reinicio de flags de verificación del updater cuando `checkForUpdates()` retorna `null` (`52c0126`).
- **build**: compilación de `@bgpads/shared` previa a `@bgpads/remote` en Vercel (`9cacb86`).

### Eliminado
- **shared / desktop / remote**: compatibilidad con comandos remotos legacy sin `requestId` (`73b7716`).

---

## [2.0.0] - 2026-11-10

Consolidación de los PRs #1–#7. Salto **major** por migración a monorepo `pnpm workspaces`, nuevo motor `AudioEngine` e incorporación de **BGPads Remote**.

> *Nota histórica:* en el commit de migración (`08277cd`), `@bgpads/desktop` pasó a `2.0.0`, mientras que `package.json` raíz quedó temporalmente en `1.0.0` hasta la unificación en `3.0.0`.

### Agregado
- **desktop**: motor `AudioEngine` con `AudioBufferCache`, modelo centralizado de fuente de audio (`source`) y banco configurable de pads tonales con selector y validación (`e2a0c9b`, `bf2c4d9`, `3562bcf`, `a49889f`, `482f844`, `16e9c7a`).
- **desktop**: botón flotante `AddPadFab` para creación de pads (`1c5cafb`).
- **desktop**: servidor HTTP + WebSocket integrado para control remoto, puente de comandos, descubrimiento en LAN, código QR y empaquetado local de Remote (`9679c3d`, `703c720`, `99d7857`, `cf6eeca`, `4b0920d`, `450173e`, `f9d0533`).
- **remote**: app web `@bgpads/remote` con conexión resiliente, controles de reproducción, progreso y tiempo restante, indicador de beat del metrónomo, fade-out, edición de pads, reordenamiento táctil y sincronización de banco tonal (`ae8fd4a`, `8df258f`, `27cf6a0`, `c02a42a`, `1d6130c`, `fcee5b2`, `6c2674a`, `aae8eb2`, `1fa7c30`, `8971ce9`, `ccf237c`, `1e30889`, `ae36ce8`).
- **shared / build**: estructura de monorepo con `pnpm workspaces`, paquete `@bgpads/shared` con constantes, tipos y validadores centralizados, y tests unitarios con Vitest (`7b1d8f7`, `08277cd`, `260d75c`, `c4d7b2d`, `87bc180`, `3636b6e`, `2b74ddb`).

### Cambiado
- **desktop**: centralización de atajos, precarga, hooks de interacción en `MainPage`, acciones de reproducción reutilizables, refactor de menú contextual, mejora de linter y limpieza de código (`2ca6842`, `bb4e783`, `5add6c5`, `d186e19`, `4e89b13`, `df52d1d`, `4c6c5a1`, `cf69a37`, `c9b527d`, `864dd7b`, `0a29646`, `4fc16cb`).
- **remote**: mejora del ciclo de vida WebSocket y reconexión automática (`4c6d7e0`).

### Rendimiento
- **desktop**: sincronización mejorada de la barra de progreso del pad en reproducción (`1a6a64c`) y simplificación del flujo de carga/precarga (`73ed1f2`).

### Corregido
- **desktop**: protección de pads activos al limpiar o cambiar archivo (`6d6a871`, `f8cda54`), liberación de buffers no usados (`e699ce8`), estabilidad de caché al cambiar banco tonal (`0a624fc`), prevención de audio obsoleto en transiciones (`9d32d5a`), normalización de keybindings tras eliminar pad (`d0d7735`) y sincronización de configuración entre ventanas (`a414992`).
- **desktop**: endurecimiento del servido estático de Remote (`5629eff`) y corrección de importación de tipo de estado remoto en preload (`a8d6f88`).

---

## [1.3.0] - 2026-08-09

### Agregado
- **desktop**: reordenamiento de pads mediante drag & drop (`8f0ffd7`).
- **desktop**: soporte de valores decimales en inputs de BPM (`14226a4`).

### Cambiado
- **desktop**: reorganización de menús de UI (`b41c2d4`) y actualización de versión a `1.3.0` (`8b624dc`).

---

## [1.2.0] - 2026-04-09

Tag de git existente: [`1.2.0`](https://github.com/kitorosano/bgpads/releases/tag/1.2.0).

### Agregado
- **desktop**: sistema de diseño inicial con tipografía Space Grotesk y estilos base (`bcab913`).
- **desktop**: aumento del BPM máximo hasta `500` (`04bda83`).
- **desktop**: traducciones i18n para el nuevo menú contextual (`007bb05`).

### Cambiado
- **desktop**: mejoras en selector de compás del menú contextual, visualización del archivo seleccionado, elementos de UI, transiciones y barra de progreso (`03bc36f`, `8b07531`, `4b4643f`, `3e52f73`).
- **desktop**: actualización de versión a `1.2.0` y documentación (`ba867c6`).

---

## [1.1.0] - 2026-02-15

### Agregado
- **desktop**: importación y exportación de pistas/configuración (`e19e34e`) y documentación en `README.md` (`089bae9`).
- **desktop**: BPM mínimo ajustado a `50` (`79b4daa`).

### Cambiado
- **desktop**: carga independiente por pista en lugar de bloquear la pantalla inicial precargando todas (`bd46887`).
- **desktop**: renombre interno `isLoaded` → `isLoading` (`5a0649f`).

### Corregido
- **desktop**: las pistas importadas ahora se persisten correctamente en la configuración (`46fb9fe`).

---

## [1.0.0] - 2025-12-14

Lanzamiento inicial (commit base `0421100` del 2025-12-05).

### Agregado
- **desktop**: aplicación base Electron + React + TypeScript + Web Audio API con crossfade, ícono de app/ventana y `README.md` inicial (`0421100`, `47376f2`).
- **desktop**: internacionalización (ES/EN), router de ventanas y hooks de tema (oscuro/claro) e idioma (`986ca6a`, `b67c1c4`).
- **desktop**: metrónomo con onda personalizada tipo woodblock, herramienta de preview (`preview_metronome.html`), BPM y compás por pad, indicador de compás, volumen independiente, BPM por defecto y acentos configurables (`238dbea`, `f931763`, `12ecc9b`, `2c1a38b`, `d956063`, `3da042c`, `bd17cb0`, `2203d8e`).
- **desktop**: salidas de audio independientes para pads y metrónomo (`b24dff4`).
- **desktop**: asignación automática de atajos de teclado y colores por pad (`46daf8a`).
- **desktop**: precarga de pistas con estado deshabilitado y spinner (`a9eb802`).
- **desktop**: acción para limpiar todos los pads y mejoras visuales del pad (BPM y nombre personalizado) (`40c4538`).
- **desktop**: persistencia de tamaño, posición y estado maximizado de ventana (`7e16313`).

### Cambiado
- **desktop**: navegación de menús de configuración/preferencias, pantalla y tamaño de carga por defecto, transición del indicador de compás, constantes, validaciones y migración de estilos inline a stylesheet (`83be98c`, `db611a7`, `a497c15`, `1ec2773`, `79ab594`, `99c8515`, `20bf2d7`, `c336080`, `52a4d75`, `c586b8f`).

### Corregido
- **desktop**: pantalla negra al iniciar (`7b8e8a2`), falta de precarga al cambiar archivo del pad (`4c07d51`), retraso en validación del input de BPM (`a398bac`) y persistencia de BPM/compás del metrónomo al detener un pad (`8d5e544`).

[3.1.0]: https://github.com/kitorosano/bgpads/releases/tag/v3.1.0
[1.2.0]: https://github.com/kitorosano/bgpads/releases/tag/1.2.0

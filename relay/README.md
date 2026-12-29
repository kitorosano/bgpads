# @bgpads/relay

Servidor WSS Relay en Node.js + TypeScript + `ws` para BGPads Control Remoto vía Internet.
Enruta mensajes validados de `@bgpads/shared` entre BGPads Desktop y BGPads Remote sin lógica musical ni persistencia en disco.

## Endpoints

| Ruta | Uso |
| --- | --- |
| `GET /health` | Healthcheck HTTP (`200 { "status": "ok", "uptime": <seg> }`) |
| `WSS /` · `WSS /ws` | Endpoint WebSocket general (rol detectado por el primer mensaje) |
| `WSS /desktop` | Endpoint restringido a BGPads Desktop |
| `WSS /mobile` | Endpoint restringido a BGPads Remote |

## Requisitos previos en VPS

- Ubuntu 24.04 con Docker y Docker Compose v2.
- Traefik 2.11 activo terminando TLS en el puerto `443`.
- Registro DNS `A`/`AAAA` de `RELAY_DOMAIN` (ej. `relay.example.com`) apuntando al VPS.

## Inspeccionar la red y labels de Traefik antes de desplegar

```bash
docker network ls
docker ps --filter "name=traefik" --format "{{.Names}} {{.Image}}"
docker inspect <traefik-container> --format '{{json .NetworkSettings.Networks}}'
```

Verifica el nombre exacto de la red externa, el `entrypoint` (`websecure`) y el `certresolver` (`letsencrypt` u otro).

## Configuración

```bash
cp relay/.env.example relay/.env
# Editar RELAY_DOMAIN, TRAEFIK_NETWORK, TRAEFIK_ENTRYPOINT, TRAEFIK_CERTRESOLVER,
# RELAY_ALLOWED_ORIGINS y opcionalmente RELAY_DESKTOP_AUTH_TOKEN.
```

Generar token opcional para Desktop:

```bash
openssl rand -base64 32
```

## Despliegue automático no interactivo (`deploy.sh`)

```bash
bash ~/bgpads/relay/deploy.sh
```

El script es idempotente: clona o actualiza la rama (`feat/wss-relay`), verifica la red externa de Traefik (`n8n-traefik_default`), genera `relay/.env` con permisos `600` y `RELAY_DESKTOP_AUTH_TOKEN` aleatorio solo si no existe (sin imprimirlo ni sobrescribirlo), ejecuta `docker compose up -d --build` y espera el healthcheck local y `https://relay.kebu.dev/health`.

Variables sobrescribibles por entorno: `REPO_DIR`, `REPO_URL`, `BRANCH`, `RELAY_DOMAIN`, `TRAEFIK_NETWORK`, `TRAEFIK_ENTRYPOINT`, `TRAEFIK_CERTRESOLVER`, `RELAY_ALLOWED_ORIGINS`.

Para leer el token generado directamente en el VPS (sin compartirlo en chats o logs):

```bash
grep ^RELAY_DESKTOP_AUTH_TOKEN ~/bgpads/relay/.env
```

## Operación

Ejecutar desde el directorio `relay/`:

```bash
# Iniciar / construir
docker compose up -d --build

# Ver estado y healthcheck
docker compose ps
docker inspect --format='{{json .State.Health}}' bgpads-relay

# Logs en tiempo real (no imprimen tokens ni codigos de pairing)
docker compose logs -f bgpads-relay

# Actualizar tras cambios en el repo
git pull
docker compose up -d --build

# Detener
docker compose down
```

## Validación remota

```bash
curl -fsS https://<RELAY_DOMAIN>/health
```

## Desarrollo local

```bash
pnpm --filter @bgpads/shared build
pnpm --filter @bgpads/relay test
pnpm --filter @bgpads/relay typecheck
pnpm --filter @bgpads/relay build
pnpm --filter @bgpads/relay start
```

# VPS deployment & security checklist (MCP-9)

This guide deploys swift-dispatch to a single VPS with Docker Compose and HTTPS through the Caddy reverse proxy. The production stack is defined in `docker-compose.prod.yml` at the repository root, with the reverse proxy in `Caddyfile.prod`.

Nothing except ports 80 and 443 is public: MySQL, Redis, the API, the queue worker, the scheduler and the SocketCluster server all live on the Compose private network. The only entry point is the Caddy `proxy` container, which terminates TLS and routes:

| Hostname | Serves |
| --- | --- |
| `CONSOLE_DOMAIN` (e.g. `console.example.com`) | The browser console (dashboard) |
| `API_DOMAIN` (e.g. `api.example.com`) | The REST API, and the SocketCluster websocket at `wss://API_DOMAIN/socketcluster/` |

Caddy provisions and renews Let's Encrypt certificates automatically, so no certificate files are managed by hand.

## Files

| File | Purpose |
| --- | --- |
| `docker-compose.prod.yml` | Production stack: `proxy`, `console`, `application`, `queue`, `scheduler`, `socket`, `database`, `cache`. |
| `Caddyfile.prod` | Caddy reverse proxy: automatic TLS, console/API/socket routing. |
| `.env.prod.example` | Every secret and domain, as placeholders. Copied to `.env.prod` on the server (gitignored). |
| `docs/vps-deployment.md` | This checklist. |

For local development use `docker-compose.yml` with `scripts/docker-install.sh` ([local-setup.md](local-setup.md)); this production file is independent of it.

---

## 1. Server prerequisites

- A Linux VPS (Ubuntu 24.04 LTS or Debian 12 recommended) with at least **2 vCPU / 4 GB RAM / 40 GB disk** (the first console build needs ~3 GB RAM).
- `root` access or a sudo user.
- Two DNS **A records** pointing at the VPS public IP: one for `CONSOLE_DOMAIN`, one for `API_DOMAIN`. Both must resolve **before** the first start, or certificate issuance fails.
- Firewall (see step 2) allowing **22** (SSH), **80** and **443** inbound; everything else closed.

## 2. Harden the VPS

Do this before installing anything. From your local machine or a root shell:

```bash
# Create a non-root user with sudo
adduser deploy && usermod -aG sudo deploy

# SSH hardening: in /etc/ssh/sshd_config set
#   PermitRootLogin no
#   PasswordAuthentication no   (after confirming key login works)
systemctl reload ssh

# Firewall: only SSH, HTTP and HTTPS
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw enable

# Automatic security updates
apt-get install -y unattended-upgrades fail2ban
dpkg-reconfigure -plow unattended-upgrades
```

Also check off:

- [ ] Automatic security updates enabled (`unattended-upgrades`).
- [ ] `fail2ban` running for SSH (`systemctl status fail2ban`).
- [ ] Swap or memory pressure handled (4 GB RAM minimum; add a swapfile on 2 GB VMs).
- [ ] VPS provider firewall (security group), if any, mirrors the `ufw` rules.
- [ ] Time sync enabled (`timedatectl` shows `System clock synchronized: yes`) — needed for TLS and cron.

## 3. Install Docker

```bash
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy        # log out and back in afterwards
docker version && docker compose version
```

## 4. Get the code and configure

On the VPS:

```bash
git clone https://github.com/Eyobyb/swift-dispatch.git
cd swift-dispatch
git checkout main && git pull

cp .env.prod.example .env.prod
```

Edit `.env.prod` and fill in:

- [ ] `CONSOLE_DOMAIN` and `API_DOMAIN` — the two DNS names from step 1.
- [ ] `APP_KEY` — `openssl rand -base64 32`.
- [ ] `MYSQL_PASSWORD` and `MYSQL_ROOT_PASSWORD` — `openssl rand -hex 24` each (hex is URL-safe, which `DATABASE_URL` requires).
- [ ] Socket auth: leave `SOCKETCLUSTER_AUTH_ENABLED=false` for the initial rollout (see step 8).
- [ ] Mail: set `MAIL_MAILER=smtp` and the `MAIL_*` values for a real provider when ready to send mail; `log` silently discards until then.

Validate before starting:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod config > /dev/null && echo OK
```

## 5. Point the console at the API (build-time config)

The console bakes its API and websocket addresses in **at build time** (`console/environments/.env.production`), so edit those two files before the first build — on the server, as uncommitted local edits:

```bash
# console/environments/.env.production
API_HOST=https://api.example.com
SOCKETCLUSTER_HOST=api.example.com
SOCKETCLUSTER_PORT=443
SOCKETCLUSTER_SECURE=true

# console/fleetbase.config.json
{ "API_HOST": "https://api.example.com" }
```

Use your real `API_DOMAIN`. After changing domains later, edit these again, then `docker compose -f docker-compose.prod.yml --env-file .env.prod build console && ... up -d console`.

## 6. Build and start

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod build console   # 5–10 min the first time
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
docker compose -f docker-compose.prod.yml --env-file .env.prod ps
```

The first `up` pulls the API and socket images and seeds the database. When the stack is stable, run the provisioning/migration script and create the first administrator:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T application ./deploy.sh
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T application php artisan fleetbase:create-admin
```

The first person to open the console can also sign up and becomes the administrator — do that promptly.

## 7. Verify

- [ ] `curl --fail --silent https://$API_DOMAIN/health` returns `"status":"ok"`.
- [ ] `curl --fail --silent https://$API_DOMAIN/` returns the Fleetbase API payload.
- [ ] `curl --fail --silent https://$CONSOLE_DOMAIN/` serves the console HTML.
- [ ] HTTP redirects to HTTPS: `curl -sI http://$API_DOMAIN/` shows a 308 to `https://`.
- [ ] Websocket path proxied: `curl -sI https://$API_DOMAIN/socketcluster/` reaches the socket server (an upgrade-related response is fine; a Caddy 502 means the socket container is down).
- [ ] Sign in to the console, confirm live updates work (the socket indicator), and submit a test order + webhook as in [open-api-webhooks.md](open-api-webhooks.md).

## 8. Roll out SocketCluster auth

The socket starts with auth off. Once drivers and integrations connect normally, turn auth on following `socket/README.md`:

```bash
# in .env.prod
SOCKETCLUSTER_AUTH_KEY=<openssl rand -hex 32>
SOCKETCLUSTER_AUTH_ENABLED=true
SOCKETCLUSTER_AUTH_MODE=log     # watch logs, then switch to enforce
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
```

One `.env.prod` feeds socket, application, queue and scheduler, so the key stays consistent everywhere.

## 9. Backups

Keep these safe **off the server** (encrypted object storage or another machine):

- [ ] `.env.prod` — without `APP_KEY` and the database passwords, backups cannot be restored. **This is the most important file.**
- [ ] Database dump, nightly:
      `docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T database mysqldump -ufleetbase -p"$MYSQL_PASSWORD" fleetbase | gzip > backup-$(date +%F).sql.gz`
- [ ] Uploaded files and extension data: the `api_storage` volume (`/fleetbase/api/storage/app`).
- [ ] Installed extensions manifest: `api_extensions` volume's `composer.json` / `composer.lock` (vendor is reinstalled from those on upgrade).

A cron entry on the host running the mysqldump into a versioned, off-box destination is enough for M1; test a restore once.

## 10. Upgrades

```bash
git pull                                                        # or checkout the release tag
docker compose -f docker-compose.prod.yml --env-file .env.prod build console
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
```

`EXTENSIONS_SYNC_ON_START` re-resolves registry extensions against the new API image before it serves; queue and scheduler wait for the application to be healthy. Take a database dump first (step 9).

## 11. Security checklist (review after every change)

- [ ] No secrets in the repo: `.env.prod` is untracked (`git check-ignore .env.prod`), and `git status` is clean of credentials. Only `.env.prod.example` placeholders are committed.
- [ ] Only ports 80/443 published (`docker compose -f docker-compose.prod.yml --env-file .env.prod ps`); no MySQL/Redis/socket ports exposed.
- [ ] `APP_DEBUG=false`, `ENVIRONMENT=production` (set in `docker-compose.prod.yml`).
- [ ] Database has a non-empty root password and a dedicated `fleetbase` user; `MYSQL_ALLOW_EMPTY_PASSWORD=no`.
- [ ] SSH: root login disabled, key-only auth.
- [ ] `ufw` active and provider firewall restricted to 22/80/443.
- [ ] Socket auth in `enforce` mode once rolled out; `SOCKETCLUSTER_OPTIONS` origins limited to the two real domains.
- [ ] Mail sender set to a real address you control before inviting users.
- [ ] Container logs rotated (10 MB × 5 files, configured in `docker-compose.prod.yml`).
- [ ] Backups running and a restore tested.

## Troubleshooting

**Certificate issuance fails.** The domain must already resolve to this server's public IP and port 80 must be reachable from the internet. Check `docker compose ... logs proxy` and `curl -sI http://$API_DOMAIN/`.

**Console loads but API calls fail.** The console's baked `API_HOST` is wrong or stale — rebuild the console (step 5). Console config is read at build time, not at runtime.

**Live updates (map, order status) don't move.** Check the socket container and the Caddy route: `docker compose ... logs socket proxy`, then `curl -sI https://$API_DOMAIN/socketcluster/`.

**First start is slow.** The console build takes 5–10 minutes and the application healthcheck has a 180-second start period while extensions re-resolve. Watch `docker compose ... logs -f application console`.

**`config` complains about a missing variable.** Every `:?` entry in `docker-compose.prod.yml` must be set in `.env.prod`; the error message names which one.

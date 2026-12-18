# Window UI beta server

Runs `feature/map-canvas` of every package at https://window-ui.flba.se, for internal testing, partners and beta
testers. It is temporary and separate from QA and production: its own droplet, database, files and secrets.

| Command (from your machine) | What it does |
|---|---|
| `infra/window-ui/deploy.sh` | Builds what is pushed to GitHub and switches to it |
| `infra/window-ui/deploy.sh status` | What is live: every package's commit, and the containers |
| `infra/window-ui/deploy.sh rollback [release]` | Back to the previous release's code. The database is not changed |
| `infra/window-ui/deploy.sh admin` | Creates the first organization and administrator |
| `infra/window-ui/deploy.sh password` | Sets a new password for someone who can't sign in |
| `infra/window-ui/deploy.sh seed` | Adds demo data from `fleetbase/showcase` to that organization |
| `infra/window-ui/deploy.sh seed pallet` | Adds Pallet demo data (`seeders/PalletDemoSeeder.php`), only while Pallet is empty |

It connects with `~/.ssh/id_rsa_fleetbase`; set `WINDOW_UI_KEY` or `WINDOW_UI_HOST` to use another key or server.

## How a deploy works

1. Takes each package in `sources.json` from its own `feature/map-canvas` branch. A package without that branch
   comes from the commit this repository pins. `"merge": "main"` also merges that branch, in the build only.
2. `link.mjs` links them into a throwaway copy. No linking is ever committed to this repository.
3. Builds the API, socket and console images. The live version keeps running; a failed build changes nothing.
4. Backs up the database (the last 10 are kept), runs the migrations, then switches over.
5. Goes back to the previous release if the new one is not healthy.

Composer refuses packages with a published security advisory. Fix the package rather than turning that off.

## Good to know

- Sign-up is closed (`Caddyfile`). Add people in IAM.
- Email is not delivered, invitations included. Read it with `ssh -L 8025:127.0.0.1:8025 root@159.223.70.185`,
  then open http://localhost:8025.
- Secrets are made on the server by the first deploy, in `/opt/window-ui/*.env`.
- Deleting the droplet `fleetbase-window-ui-beta` and the firewall `window-ui-beta` removes everything.

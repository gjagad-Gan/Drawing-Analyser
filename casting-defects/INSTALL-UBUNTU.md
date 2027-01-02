# Install on an Ubuntu server

For Ubuntu 22.04 or 24.04. The server needs internet access: to download components during installation,
and to reach `api.anthropic.com` whenever a plan is prepared.

## Quick install

Copy the package from your PC:

```bash
scp casting-defects.tar.gz USER@SERVER-IP:~
```

Then on the server:

```bash
sudo tar -xzf ~/casting-defects.tar.gz -C /opt
sudo /opt/casting-defects/install.sh
```

It installs Docker if needed, asks for your Claude API key, starts the app, sets up a nightly backup and
prints the address to open. To update later, copy the new package and run the same two commands.

The steps below do the same by hand.

## 1. Install Docker (once)

Skip this if `docker compose version` already works.

```bash
sudo apt update
sudo apt install -y docker.io docker-compose-v2 docker-buildx
```

## 2. Copy the app to the server

From your PC, in the folder holding the package:

```bash
scp casting-defects.tar.gz USER@SERVER-IP:~
```

On the server:

```bash
sudo tar -xzf ~/casting-defects.tar.gz -C /opt
cd /opt/casting-defects
```

## 3. Set the keys

```bash
sudo cp .env.example .env
sudo chmod 600 .env
sudo nano .env
```

Fill in `APP_API_KEY` (a long access key you choose for your team) and `ANTHROPIC_API_KEY`.
Change `PORT` if 8090 is already in use.

## 4. Start

```bash
sudo docker compose up -d --build
curl http://localhost:8090/health        # should print {"status":"ok"}
```

Open `http://SERVER-IP:8090` from any PC on your network. The app starts again by itself after a reboot.

## 5. Daily backup

```bash
echo '0 1 * * * root /opt/casting-defects/backup.sh' | sudo tee /etc/cron.d/casting-defects
sudo ./backup.sh                         # test it now
```

This keeps the newest 30 in `backups/`. Copy them to another machine as well.

To restore one:

```bash
sudo docker compose down
sudo mv data data.old && sudo mkdir data
sudo tar -xzf backups/FILE.tar.gz -C data
sudo docker compose up -d
```

## Updating

Run `sudo ./backup.sh`, extract the new package over `/opt` as in step 2, then run
`sudo docker compose up -d --build`. Your `.env`, `data` and `backups` are kept.

## Security

- Keep it on the internal network. Do not forward the port from your router or firewall.
- Docker opens its port even when `ufw` blocks it, so do not rely on `ufw` to restrict access.
- The page uses plain HTTP, so the access key is not encrypted on your network. For HTTPS, put it behind
  a reverse proxy such as nginx or Caddy.

## If something is wrong

```bash
sudo docker compose ps
sudo docker compose logs --tail 50
```

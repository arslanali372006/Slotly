# Run Slotly in a GitHub Codespace

A free way to put the full stack online for a demo, with no server, domain or payment card. It runs the same
containers as `docs/DEPLOY.md`. It is not production hosting: it is one machine, and it stops when idle.

```
Internet -> Codespaces HTTPS address -> web (nginx) :3000 -+-> /            the React app
                                                           +-> /api/auth    -> auth
                                                           +-> /api/booking -> booking
                                                           +-> /api/billing -> billing
                                        db, redis, 2 workers: internal only
```

| File | Purpose |
|---|---|
| `docker-compose.prod.yml` | the production stack |
| `compose.codespace.yml` | publishes the web container on port 3000, in place of Caddy |
| `scripts/start_codespace.sh` | creates the passwords, starts the containers and prints the link |

## 1. Start

On the repository page, choose **Code > Codespaces > Create codespace**. In its terminal, run:

```bash
bash scripts/start_codespace.sh
```

The first build takes a few minutes. It ends with `Slotly is running:` and the site's address.

The script writes generated passwords to `.env.production`. That file is git-ignored. Do not commit it.

## 2. Make the link public

The script tries to make port 3000 public. Check it in the **Ports** tab: if 3000 says Private, right-click it and
choose **Port Visibility > Public**. While the port is private, sign-up and sign-in fail with a 404 error.

## 3. Check it

```bash
docker compose -f docker-compose.prod.yml -f compose.codespace.yml --env-file .env.production ps
```

Eight containers should be up: web, auth, booking, billing, notification-worker, billing-worker, db and redis.

The site starts empty. Create a salon at `/signup`, add a service, a team member and working hours, then book as a
customer at `/s/<booking link>` in a private window.

## 4. Restart

A codespace stops after 30 minutes without activity by default, and visits to the site do not count. Reopen the
same codespace from https://github.com/codespaces, run the script again and check that port 3000 is still public.

The passwords and salon data are kept across restarts. Deleting the codespace deletes them.

## Limits

- One machine: no scaling, failover or automatic backups.
- The free Codespaces allowance is limited, so stop the codespace when it is not needed.
- For a lasting deployment with its own domain, use `docs/DEPLOY.md`.

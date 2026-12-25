# Deploying vynd.dev

One Fly.io machine in London runs the app. Cloudflare sits in front and serves the pages, scripts and fonts from its cache.

## Every deploy

```sh
bun run deploy
```

This deploys to Fly and then clears Cloudflare's cache. Don't use plain `fly deploy`: it leaves old pages cached.
Restarting the machine also clears the saved workshop reports, which are kept in memory.

## First-time setup

### 1. Fly

The app name in `fly.toml` is `vynd-dev`. If it's taken, pick another and change it there.

```sh
fly auth login
fly apps create vynd-dev
fly secrets set --stage VPK_SESSION_SECRET=<long random value>
fly deploy --ha=false
fly scale count 1
```

Make the random value with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Changing it later signs everyone out of Steam.

Check that `https://vynd-dev.fly.dev` works before going on.

### 2. Domain

vynd.dev has to be a zone in Cloudflare, with the registrar pointing at Cloudflare's nameservers.

```sh
fly certs add vynd.dev
fly certs setup vynd.dev
```

In Cloudflare, under **DNS**, add the records Fly prints:

- `A` and `AAAA` for `vynd.dev`, **proxied** (orange cloud)
- the `_fly-ownership` `TXT` record, which lets Fly issue its certificate through the proxy

Then under **SSL/TLS**:

- Set the encryption mode to **Full (strict)**. Flexible causes a redirect loop.
- Turn on **Always Use HTTPS**.

`fly certs check vynd.dev` shows when the certificate is ready.

### 3. Cloudflare cache

Cloudflare doesn't cache HTML by default. Under **Caching > Cache Rules**, create a rule:

- **Expression:** `(http.host eq "vynd.dev" and not starts_with(http.request.uri.path, "/api/"))`
- **Cache eligibility:** Eligible for cache
- **Edge TTL:** Use cache-control header if present, bypass cache if not
- **Browser TTL:** Respect origin

The `/api/` exclusion matters: those responses carry Steam sign-ins.

Under **Caching > Tiered Cache**, turn on Smart Tiered Cache. Leave Rocket Loader off.

### 4. Cache clearing

Create a Cloudflare API token with only the **Zone > Cache Purge** permission for vynd.dev. Put it in `.env`, which git ignores, with the zone ID from the domain's overview page:

```sh
CLOUDFLARE_ZONE_ID=...
CLOUDFLARE_API_TOKEN=...
```

## Checking it

```sh
curl -sI https://vynd.dev/ | grep -i cf-cache-status                   # MISS, then HIT
curl -sI https://vynd.dev/vpk-check | grep -i cf-cache-status          # MISS, then HIT
curl -s -o /dev/null -D - https://vynd.dev/api/steam/session | grep -i cf-cache-status   # DYNAMIC or BYPASS, never HIT
```

Then sign in to Steam on the site and check a workshop map, since that depends on Steam accepting sign-ins from Fly.

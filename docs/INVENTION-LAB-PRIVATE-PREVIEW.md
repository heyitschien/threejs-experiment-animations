# Invention Lab v1.0 — Private Cloudflare Preview Runbook

Repeatable static packaging, local verification, and private Cloudflare **Workers Static Assets** deployment guide for the frozen **Invention Lab v1.0** baseline (`b1a2d6c79b5a74db34a0f0212d9888db55037448`).

- **Zero new frameworks or npm dependencies** — uses existing staged `vite` and `playwright` via `LAB_NODE`.
- **Zero CAD regeneration or engineering source edits** — packages exact tracked CAD-derived bytes and verifies every SHA-256 against `manifest.json` and `src/assets/blender-tentacle.glb`.
- **No generated `dist/` or credentials committed** — default output (`dist/private-preview/`) is gitignored.

---

## 1. Target Cloudflare Configuration (Personal Account Only)

| Setting | Required Value |
| --- | --- |
| Deployment model | **Workers Static Assets** (not a new Pages project) |
| Account ID (personal only) | `1a910cb06eeca88a0ce8d303897ce338` |
| Dedicated Worker | `invention-lab-preview` |
| Exact Hostname | `https://invention-lab-preview.heyitschien.workers.dev` |
| Cloudflare Access App ID | `5b64dc3e-0faf-471d-ae53-a8c39569576b` (owner-only allow policy) |
| Routing Constraints | `workers_dev: true`, `preview_urls: false`, zero extra routes or custom domains |

Do **not** broaden permissions, alter Access policies, touch other Workers, or deploy to any public fallback URL.

---

## 2. Build & Verify Static Preview Locally

From the repository root using the approved `LAB_NODE` runtime:

```sh
# Build dist/private-preview/, audit SHA-256 integrity, subpaths, size limits & hygiene,
# and run desktop + mobile-emulation Playwright QA:
"$LAB_NODE" scripts/package-private-preview.mjs --verify

# Optional: serve the assembled bundle locally on 127.0.0.1:4180 for manual inspection
"$LAB_NODE" scripts/package-private-preview.mjs --serve --port 4180
```

### Packaged Routes & Verified v1.0 Baseline Hashes

| Route | Files | Total Size | Largest File (`< 25 MiB` limit) | Verified Key SHA-256 |
| --- | ---: | ---: | --- | --- |
| `/` (portal + `_headers`) | 2 | `7.3 KB` | `index.html` (`7.1 KB`) | `X-Robots-Tag: noindex, nofollow` |
| `/octo/` | 5 | `914.1 KB` | `octo/assets/index-*.js` (`662.0 KB`) | `blender-tentacle-*.glb`: `cd0eaaeedac44f0ff6ed273b14a9be3b7ebc29209214ec134cd8b65d27d8d305` |
| `/lw-shade-001/` | 20 | `3.15 MB` | `lw-shade-001/assets/hero.png` (`1.36 MB`) | `manifest.json`: `0860ea8bbed52ede9a86180058c5e873017b65d56f91c7f6acac6533fbd80aaa` (16/16 assets exact) |
| `/lw-shade-002/` | 16 | `14.42 MB` | `lw-shade-002/assets/shade_full.glb` (`3.39 MB`) | `manifest.json`: `67c5c08922d874c30acd82d5492451cd5bdbec26966eac65560195e7942503db` (12/12 assets exact) |
| **Total** | **43** | **18.50 MB** | `shade_full.glb` (**3.39 MB**) | `cloudflare_25mib_limit_ok: true`, `hygiene_ok: true` |

Notes:
- `--verify` runs Playwright Chromium (`PLAYWRIGHT_BROWSERS_PATH=0`) in both desktop (`1440×900`) and mobile-emulation (`390×844`, touch orbit via CDP) profiles. Mobile QA is browser emulation, not physical iPhone QA.
- In loopback-restricted sandboxes, `--verify` automatically falls back to Playwright's in-memory `https://preview.local` router (`transport: "playwright-route"`). Locally outside a sandbox, it uses `http://127.0.0.1` (`transport: "http-loopback"`).

---

## 3. Pre-Deploy Safety Gate (Required Before Upload)

Before uploading any static engineering assets, verify ALL of the following:

1. **Unauthenticated edge requests redirect to Cloudflare Access login** (not bare `200`, not unauthenticated placeholder `403`):
   ```sh
   for path in / /octo/ /lw-shade-001/ /lw-shade-002/ /lw-shade-002/assets/shade_full.glb; do
     echo "=== $path ==="
     curl -sSI --max-time 10 "https://invention-lab-preview.heyitschien.workers.dev${path}" \
       | grep -iE '^(HTTP/|location:|www-authenticate:)'
   done
   ```
   Expected on every path: `HTTP/2 302`, `location: https://*.cloudflareaccess.com/cdn-cgi/access/login/invention-lab-preview.heyitschien.workers.dev?...`, and `www-authenticate: Cloudflare-Access ...`.

2. **Authorized Cloudflare CLI session & target verification** (using an existing authorized `cf` or `wrangler` session — do not install unapproved tools or store tokens in this repo):
   - Confirm active account is personal account `1a910cb06eeca88a0ce8d303897ce338` (e.g., `wrangler whoami`).
   - Confirm Access app `5b64dc3e-0faf-471d-ae53-a8c39569576b` covers exact hostname `invention-lab-preview.heyitschien.workers.dev` with the owner-only allow policy.
   - Confirm Worker `invention-lab-preview` has `workers.dev` enabled, `preview_urls` disabled, and no additional routes or custom domains.

If any pre-deploy check fails or an authorized CLI session is unavailable, **stop and leave the 403 placeholder intact**.

---

## 4. Deploy Static Assets Only (Workers Static Assets)

Write a non-committed config file outside the uploaded assets directory (e.g., `/tmp/invention-lab-preview.wrangler.jsonc`, pointing `assets.directory` at the verified `dist/private-preview` build):

```jsonc
{
  "name": "invention-lab-preview",
  "account_id": "1a910cb06eeca88a0ce8d303897ce338",
  "compatibility_date": "2026-11-28",
  "workers_dev": true,
  "preview_urls": false,
  "assets": {
    "directory": "/ABS/PATH/TO/dist/private-preview",
    "html_handling": "auto-trailing-slash",
    "not_found_handling": "none"
  }
}
```

Deploy using your authorized Cloudflare CLI (official `cf` or `wrangler` command):

```sh
wrangler deploy --config /tmp/invention-lab-preview.wrangler.jsonc
# (or equivalent authorized `cf` Workers Static Assets deploy command targeting the same config)
```

---

## 5. Post-Deploy Verification & Emergency Rollback

1. **Re-run unauthenticated edge checks immediately after deploy** (same `curl` loop from Section 3) across `/`, `/octo/`, `/lw-shade-001/`, `/lw-shade-002/`, and `/lw-shade-002/assets/shade_full.glb`. Every path MUST return `302` to Cloudflare Access login.
2. **Verify authenticated session** in an owner browser session signed in through Cloudflare Access:
   - Root `/` portal loads and links to `/octo/`, `/lw-shade-001/`, `/lw-shade-002/`.
   - `/octo/` renders and orbits/resets cleanly (and `/octo/?tentacle=blender` loads the Blender arm GLB).
   - `/lw-shade-001/` and `/lw-shade-002/` report ready state (`6` and `51` components, SHA-256 verified) with working angle slider, orbit, explode/reassemble, and reset.
3. **Emergency rollback (if unexpected exposure is observed):** immediately disable ONLY `invention-lab-preview`'s `workers.dev` route by setting `"workers_dev": false` in `/tmp/invention-lab-preview.wrangler.jsonc` and re-running `wrangler deploy --config /tmp/invention-lab-preview.wrangler.jsonc` (or toggling `workers.dev` off for `invention-lab-preview` in the Cloudflare dashboard). Do not modify any other Worker.

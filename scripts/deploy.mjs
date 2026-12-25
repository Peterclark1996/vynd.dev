/**
 * Deploys to Fly, then clears Cloudflare's cache so visitors get the new pages. See DEPLOY.md.
 * Needs CLOUDFLARE_ZONE_ID and CLOUDFLARE_API_TOKEN, from the environment or .env.
 */

import { spawnSync } from "node:child_process"

const { CLOUDFLARE_ZONE_ID: zone, CLOUDFLARE_API_TOKEN: token } = process.env
const stop = message => {
    process.stderr.write(`${message}\n`)
    process.exit(1)
}

// Checked first: old cached pages would point at scripts the new version no longer has
if (!zone || !token) stop("Set CLOUDFLARE_ZONE_ID and CLOUDFLARE_API_TOKEN in .env before deploying. See DEPLOY.md.")

const deploy = spawnSync("fly", ["deploy", "--ha=false"], { stdio: "inherit" })
if (deploy.error) stop(`Couldn't run fly: ${deploy.error.message}`)
if (deploy.status !== 0) stop("The Fly deploy failed, so Cloudflare's cache was left alone.")

const purge = await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ purge_everything: true })
}).catch(error => stop(`The new version is live, but Cloudflare couldn't be reached to clear its cache: ${error.message}`))
const result = await purge.json().catch(() => null)
if (!result?.success) {
    stop(`The new version is live, but Cloudflare's cache wasn't cleared (${purge.status}): ${JSON.stringify(result?.errors)}\nPurge it in the dashboard.`)
}

process.stdout.write("Deployed, and Cloudflare's cache is cleared.\n")

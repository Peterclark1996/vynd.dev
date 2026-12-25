/**
 * Serves the built client files (prerendered pages, scripts, fonts) from memory.
 *
 * `Cache-Control` is for browsers. `Cloudflare-CDN-Cache-Control` is for Cloudflare, which removes it:
 * pages stay cached there until a deploy purges them, while browsers always check for a newer one.
 */

import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { extname, join, relative, sep } from "node:path"

const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml",
    ".woff2": "font/woff2"
}

function cacheHeaders(path) {
    // Names under /assets/ contain a hash of the contents, so a changed file is always a new URL
    if (path.startsWith("/assets/")) return { "Cache-Control": "public, max-age=31536000, immutable" }
    if (path.startsWith("/fonts/")) return { "Cache-Control": "public, max-age=2592000" }
    if (path.endsWith(".html")) return { "Cache-Control": "public, max-age=0, must-revalidate", "Cloudflare-CDN-Cache-Control": "public, max-age=86400" }
    return { "Cache-Control": "public, max-age=86400" }
}

/** `/index.html` is served at `/`, and `/vpk-check/index.html` at `/vpk-check`. */
const urlFor = path => (path.endsWith("/index.html") ? path.slice(0, -"/index.html".length) || "/" : path)

/** Reads every file under `root` and returns a function that answers requests for them, or null for anything else. */
export async function loadStaticFiles(root) {
    const entries = await readdir(root, { recursive: true, withFileTypes: true })
    const paths = entries.filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name))
    const known = new Set(paths)
    const files = new Map()

    await Promise.all(
        paths
            .filter(path => !path.endsWith(".br"))
            .map(async path => {
                const name = `/${relative(root, path).split(sep).join("/")}`
                const body = await readFile(path)
                files.set(urlFor(name), {
                    body,
                    brotli: known.has(`${path}.br`) ? await readFile(`${path}.br`) : null,
                    headers: {
                        "Content-Type": TYPES[extname(path)] ?? "application/octet-stream",
                        "X-Content-Type-Options": "nosniff",
                        ETag: `W/"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"`,
                        ...cacheHeaders(name)
                    }
                })
            })
    )

    return request => {
        if (request.method !== "GET" && request.method !== "HEAD") return null
        const { pathname } = new URL(request.url)
        const file = files.get(pathname)
        if (!file) {
            // A missing build file must not be remembered, or reach the app and come back as a page
            return pathname.startsWith("/assets/") ? new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } }) : null
        }

        const headers = new Headers(file.headers)
        if (file.brotli) headers.set("Vary", "Accept-Encoding")
        const known = request.headers.get("if-none-match")?.split(/\s*,\s*/) ?? []
        if (known.some(tag => tag.replace(/^W\//, "") === file.headers.ETag.slice(2))) return new Response(null, { status: 304, headers })

        const useBrotli = file.brotli && /\bbr\b/.test(request.headers.get("accept-encoding") ?? "")
        const body = useBrotli ? file.brotli : file.body
        if (useBrotli) headers.set("Content-Encoding", "br")
        headers.set("Content-Length", String(body.length))
        return new Response(request.method === "HEAD" ? null : body, { headers })
    }
}

/** Production server: built files come from memory, and everything else (the API, "not found" pages) goes to the app. */

import { join } from "node:path"
import { serve } from "srvx"
import app from "../dist/server/server.js"
import { loadStaticFiles } from "./static-files.mjs"

if ((process.env.VPK_SESSION_SECRET ?? "").length < 16) {
    process.stderr.write("VPK_SESSION_SECRET is missing or under 16 characters: Steam sign-ins will be lost whenever the server restarts.\n")
}

const serveStatic = await loadStaticFiles(join(import.meta.dirname, "../dist/client"))

serve({
    port: Number(process.env.PORT ?? 3000),
    hostname: "0.0.0.0",
    // Lets a running workshop check finish during a deploy. Stays under kill_timeout in fly.toml.
    gracefulShutdown: { gracefulTimeout: 25 },
    fetch: async request => {
        const file = serveStatic(request)
        if (file) return file
        const response = await app.fetch(request)
        if (response.headers.has("cache-control")) return response
        const headers = new Headers(response.headers)
        headers.set("Cache-Control", "no-store")
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
    }
})

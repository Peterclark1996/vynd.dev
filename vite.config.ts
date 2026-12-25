import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
    server: { port: 3000 },
    resolve: { tsconfigPaths: true },
    plugins: [
        tanstackStart({
            // Every page is the same for everyone, so all of them are built as static HTML that Cloudflare can cache
            prerender: { enabled: true, crawlLinks: true, failOnError: true },
            server: { build: { inlineCss: true } }
        }),
        viteReact()
    ]
})

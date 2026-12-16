import { createFileRoute } from "@tanstack/react-router"

/** The stored report for one version of a workshop map. No sign-in needed; 404 until someone has checked that version. */
export const Route = createFileRoute("/api/workshop/report")({
    server: {
        handlers: {
            GET: async ({ request }) => {
                const { getReport } = await import("~/server/workshop-reports")
                const params = new URL(request.url).searchParams
                const body = getReport({ id: params.get("id") ?? "", manifestId: params.get("manifest") })
                if (!body) return Response.json({ error: "This version hasn't been checked yet." }, { status: 404, headers: { "Cache-Control": "no-store" } })
                return new Response(body, {
                    headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" }
                })
            }
        }
    }
})

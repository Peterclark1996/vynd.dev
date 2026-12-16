import { createFileRoute } from "@tanstack/react-router"
import type { Progress } from "~/routes/vpk-check/-lib/analyze"

export type CheckMessage = { type: "progress"; progress: Progress } | { type: "done"; manifestId: string } | { type: "error"; message: string }

const fail = (error: string, status: number, headers?: HeadersInit) =>
    Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...(headers as Record<string, string>) } })

/**
 * Checks a workshop map's current version with the visitor's Steam sign-in, streaming progress as
 * one JSON message per line. When it says "done", the report is ready at /api/workshop/report.
 */
export const Route = createFileRoute("/api/workshop/check")({
    server: {
        handlers: {
            POST: async ({ request }) => {
                const { readSession, clearSessionCookie } = await import("~/server/session-cookie")
                const { getWorkshopDetails, openWorkshopItem, parseWorkshopId, SteamAccessError, WorkshopError } = await import("~/server/steam")
                const { checkWorkshopMap, getReport } = await import("~/server/workshop-reports")
                const { VpkError } = await import("~/routes/vpk-check/-lib/vpk")

                const session = readSession(request)
                if (!session) return fail("signin", 401)
                const id = parseWorkshopId(new URL(request.url).searchParams.get("id"))
                if (!id) return fail("That doesn't look like a workshop link or ID.", 400)

                let manifestId: string
                let content: Awaited<ReturnType<typeof openWorkshopItem>> | null = null
                try {
                    const details = await getWorkshopDetails(id)
                    if (!details.manifestId) throw new WorkshopError("This workshop item has no downloadable content.")
                    manifestId = details.manifestId
                    if (!getReport({ id, manifestId })) content = await openWorkshopItem(session, manifestId)
                } catch (error) {
                    if (error instanceof SteamAccessError && error.message === "expired") {
                        return fail("signin", 401, { "Set-Cookie": clearSessionCookie(request) })
                    }
                    if (error instanceof SteamAccessError || error instanceof WorkshopError) return fail(error.message, 403)
                    return fail("Steam couldn't send this item's file list. Try again in a moment.", 502)
                }

                const encoder = new TextEncoder()
                let open = true
                const stream = new ReadableStream<Uint8Array>({
                    async start(controller) {
                        const send = (message: CheckMessage) => {
                            if (open) controller.enqueue(encoder.encode(`${JSON.stringify(message)}\n`))
                        }
                        try {
                            if (content) await checkWorkshopMap(id, manifestId, content, progress => send({ type: "progress", progress }))
                            send({ type: "done", manifestId })
                        } catch (error) {
                            send({ type: "error", message: error instanceof VpkError ? error.message : "Steam stopped sending this map's files. Try again." })
                        }
                        if (open) controller.close()
                    },
                    cancel() {
                        open = false
                    }
                })
                return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } })
            }
        }
    }
})

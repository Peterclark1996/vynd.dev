import { createFileRoute } from "@tanstack/react-router"

/** Public details of a CS2 workshop item, and whether its current version already has a report. No sign-in needed. */
export const Route = createFileRoute("/api/workshop/details")({
    server: {
        handlers: {
            GET: async ({ request }) => {
                const { getWorkshopDetails, parseWorkshopId, WorkshopError } = await import("~/server/steam")
                const { getReport } = await import("~/server/workshop-reports")
                const id = parseWorkshopId(new URL(request.url).searchParams.get("id"))
                if (!id) return Response.json({ error: "That doesn't look like a workshop link or ID." }, { status: 400 })
                try {
                    const details = await getWorkshopDetails(id)
                    return Response.json({ ...details, checked: getReport(details) !== null }, { headers: { "Cache-Control": "no-store" } })
                } catch (error) {
                    const message = error instanceof WorkshopError ? error.message : "Couldn't reach Steam. Try again in a moment."
                    return Response.json({ error: message }, { status: error instanceof WorkshopError ? 404 : 502 })
                }
            }
        }
    }
})

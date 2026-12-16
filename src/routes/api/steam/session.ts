import { createFileRoute } from "@tanstack/react-router"

/** GET reports who is signed in with Steam; DELETE signs out by deleting the cookie. */
export const Route = createFileRoute("/api/steam/session")({
    server: {
        handlers: {
            GET: async ({ request }) => {
                const { readSession } = await import("~/server/session-cookie")
                const session = readSession(request)
                return Response.json(session ? { signedIn: true, accountName: session.accountName } : { signedIn: false }, {
                    headers: { "Cache-Control": "no-store" }
                })
            },
            DELETE: async ({ request }) => {
                const { clearSessionCookie } = await import("~/server/session-cookie")
                return Response.json({ signedIn: false }, { headers: { "Set-Cookie": clearSessionCookie(request), "Cache-Control": "no-store" } })
            }
        }
    }
})

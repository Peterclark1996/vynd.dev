import { createFileRoute } from "@tanstack/react-router"

const json = (body: unknown, init?: ResponseInit) => Response.json(body, { ...init, headers: { "Cache-Control": "no-store", ...init?.headers } })

/** QR sign-in with the Steam mobile app: POST starts one, GET polls it, DELETE cancels it. */
export const Route = createFileRoute("/api/steam/login")({
    server: {
        handlers: {
            POST: async () => {
                const { startQrLogin } = await import("~/server/steam")
                try {
                    return json(await startQrLogin())
                } catch {
                    return json({ error: "Steam's sign-in service didn't respond. Try again in a moment." }, { status: 502 })
                }
            },
            GET: async ({ request }) => {
                const { pollQrLogin } = await import("~/server/steam")
                const { sessionCookie } = await import("~/server/session-cookie")
                const id = new URL(request.url).searchParams.get("id") ?? ""
                const poll = pollQrLogin(id)
                if (poll.status === "done" && poll.result) {
                    return json({ status: "done", accountName: poll.result.accountName }, { headers: { "Set-Cookie": sessionCookie(request, poll.result) } })
                }
                return json({ status: poll.status, qrUrl: poll.qrUrl })
            },
            DELETE: async ({ request }) => {
                const { cancelQrLogin } = await import("~/server/steam")
                cancelQrLogin(new URL(request.url).searchParams.get("id") ?? "")
                return json({ ok: true })
            }
        }
    }
})

import { useEffect, useMemo, useRef, useState } from "react"
import { encode } from "uqr"

type LoginState = { status: "starting" } | { status: "waiting" | "scanned"; id: string; qrUrl: string } | { status: "expired" | "failed"; message: string }

function QrCode({ value }: { value: string }) {
    const path = useMemo(() => {
        const { data } = encode(value, { ecc: "M", border: 0 })
        let d = ""
        data.forEach((row, y) => {
            row.forEach((on, x) => {
                if (on) d += `M${x} ${y}h1v1h-1z`
            })
        })
        return { d, size: data.length }
    }, [value])

    // Dark modules on a light tile: phone scanners expect this polarity
    return (
        <svg className="qr" viewBox={`-3 -3 ${path.size + 6} ${path.size + 6}`} role="img" aria-label="Steam sign-in QR code" shapeRendering="crispEdges">
            <rect x="-3" y="-3" width={path.size + 6} height={path.size + 6} className="qr-tile" />
            <path d={path.d} className="qr-modules" />
        </svg>
    )
}

/** QR sign-in: the visitor scans the code in the Steam mobile app and approves it there. */
export function SteamSignIn({ onDone, onCancel }: { onDone: (accountName: string) => void; onCancel: () => void }) {
    const [state, setState] = useState<LoginState>({ status: "starting" })
    const [attempt, setAttempt] = useState(0)
    const done = useRef(onDone)
    done.current = onDone

    useEffect(() => {
        let live = true
        let id: string | null = null
        let timer: ReturnType<typeof setTimeout> | undefined
        setState({ status: "starting" })

        const poll = async () => {
            if (!live || !id) return
            try {
                const response = await fetch(`/api/steam/login?id=${id}`, { cache: "no-store" })
                const body = (await response.json()) as { status: string; qrUrl?: string; accountName?: string }
                if (!live) return
                if (body.status === "done" && body.accountName) {
                    id = null
                    done.current(body.accountName)
                    return
                }
                if (body.status === "expired" || body.status === "failed") {
                    id = null
                    setState({
                        status: body.status,
                        message: body.status === "expired" ? "The code expired before it was approved." : "Steam turned down the sign-in."
                    })
                    return
                }
                if (body.qrUrl && (body.status === "waiting" || body.status === "scanned")) {
                    const qrUrl = body.qrUrl
                    const loginId = id
                    setState({ status: body.status, id: loginId, qrUrl })
                }
            } catch {
                // Network blip: keep polling
            }
            timer = setTimeout(poll, 2000)
        }

        fetch("/api/steam/login", { method: "POST" })
            .then(async response => {
                const body = (await response.json()) as { id?: string; qrUrl?: string; error?: string }
                if (!live) return
                if (!response.ok || !body.id || !body.qrUrl) {
                    setState({ status: "failed", message: body.error ?? "Steam's sign-in service didn't respond." })
                    return
                }
                id = body.id
                setState({ status: "waiting", id: body.id, qrUrl: body.qrUrl })
                timer = setTimeout(poll, 2000)
            })
            .catch(() => live && setState({ status: "failed", message: "Steam's sign-in service didn't respond." }))

        return () => {
            live = false
            clearTimeout(timer)
            if (id) void fetch(`/api/steam/login?id=${id}`, { method: "DELETE" }).catch(() => undefined)
        }
    }, [attempt])

    return (
        <div className="signin">
            <div className="signin-code">
                {state.status === "waiting" || state.status === "scanned" ? <QrCode value={state.qrUrl} /> : <div className="qr qr-placeholder" />}
            </div>
            <div className="signin-text">
                <p className="signin-title">Sign in with Steam</p>
                {state.status === "starting" && <p>Getting a code from Steam…</p>}
                {state.status === "waiting" && (
                    <p>
                        Open the Steam app on your phone, go to <span className="signin-em">Steam Guard</span>, tap the QR icon and scan this code.
                    </p>
                )}
                {state.status === "scanned" && <p>Scanned. Approve the sign-in in the Steam app.</p>}
                {(state.status === "expired" || state.status === "failed") && <p role="alert">{state.message}</p>}
                <p className="signin-note">
                    vynd keeps the sign-in in an encrypted cookie in this browser and only uses it to read workshop files. Signing out deletes it.
                </p>
                <div className="signin-actions">
                    {(state.status === "expired" || state.status === "failed") && (
                        <button type="button" className="button" onClick={() => setAttempt(a => a + 1)}>
                            Get a new code
                        </button>
                    )}
                    <button type="button" className="text-button" onClick={onCancel}>
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    )
}

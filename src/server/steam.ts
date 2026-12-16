/**
 * Steam sign-in (QR code approved in the Steam mobile app) and workshop file access for vpk check.
 *
 * CS2 workshop items have no public download URL: their files live in Steam's depot CDN and
 * need a signed-in account that owns CS2. The visitor signs in with their own account; the
 * resulting refresh token is kept only in their encrypted cookie (see session-cookie.ts).
 */

import { createHash, randomUUID } from "node:crypto"
import { EAuthTokenPlatformType, LoginSession } from "steam-session"
import SteamUser from "steam-user"
import type { SteamSession } from "./session-cookie"
import type { WorkshopContent } from "./workshop-reports"

const CS2_APP_ID = 730

// ---- QR sign-in ---------------------------------------------------------------

export type LoginStatus = "waiting" | "scanned" | "done" | "expired" | "failed"

type PendingLogin = {
    session: LoginSession
    qrUrl: string
    status: LoginStatus
    result: SteamSession | null
    created: number
}

const LOGIN_TIMEOUT = 3 * 60 * 1000
const logins = new Map<string, PendingLogin>()

function sweepLogins() {
    const now = Date.now()
    for (const [id, login] of logins) {
        if (now - login.created > LOGIN_TIMEOUT + 60_000) {
            login.session.cancelLoginAttempt()
            logins.delete(id)
        }
    }
}

export async function startQrLogin(): Promise<{ id: string; qrUrl: string }> {
    sweepLogins()
    const session = new LoginSession(EAuthTokenPlatformType.SteamClient)
    session.loginTimeout = LOGIN_TIMEOUT
    const started = await session.startWithQR()
    if (!started.qrChallengeUrl) throw new Error("Steam did not return a QR code.")

    const id = randomUUID()
    const login: PendingLogin = { session, qrUrl: started.qrChallengeUrl, status: "waiting", result: null, created: Date.now() }
    logins.set(id, login)

    session.on("debug", (message: string, data?: { newChallengeUrl?: string }) => {
        if (message === "poll response" && data?.newChallengeUrl) login.qrUrl = data.newChallengeUrl
    })
    session.on("remoteInteraction", () => {
        if (login.status === "waiting") login.status = "scanned"
    })
    session.on("authenticated", () => {
        login.result = { refreshToken: session.refreshToken, accountName: session.accountName }
        login.status = "done"
    })
    session.on("timeout", () => {
        login.status = "expired"
    })
    session.on("error", () => {
        login.status = "failed"
    })

    return { id, qrUrl: login.qrUrl }
}

export function pollQrLogin(id: string): { status: LoginStatus; qrUrl?: string; result?: SteamSession } {
    const login = logins.get(id)
    if (!login) return { status: "expired" }
    if (login.status === "done" && login.result) {
        logins.delete(id)
        return { status: "done", result: login.result }
    }
    if (login.status === "expired" || login.status === "failed") logins.delete(id)
    return { status: login.status, qrUrl: login.qrUrl }
}

export function cancelQrLogin(id: string) {
    const login = logins.get(id)
    if (login) {
        login.session.cancelLoginAttempt()
        logins.delete(id)
    }
}

// ---- Signed-in clients ----------------------------------------------------------

type CachedClient = { client: SteamUser; ready: Promise<SteamUser>; lastUsed: number }
const clients = new Map<string, CachedClient>()
const CLIENT_IDLE = 10 * 60 * 1000

setInterval(() => {
    const now = Date.now()
    for (const [key, cached] of clients) {
        if (now - cached.lastUsed > CLIENT_IDLE) {
            cached.client.logOff()
            clients.delete(key)
        }
    }
}, 60_000).unref?.()

export class SteamAccessError extends Error {}

const clientKey = (session: SteamSession) => createHash("sha256").update(session.refreshToken).digest("hex")

function getClient(session: SteamSession): Promise<SteamUser> {
    const key = clientKey(session)
    const cached = clients.get(key)
    if (cached) {
        cached.lastUsed = Date.now()
        return cached.ready
    }

    const client = new SteamUser({ dataDirectory: null, autoRelogin: false, renewRefreshTokens: false })
    const forget = () => {
        if (clients.get(key)?.client === client) clients.delete(key)
    }
    client.on("disconnected", forget)
    const ready = new Promise<SteamUser>((resolve, reject) => {
        const timer = setTimeout(() => {
            forget()
            client.logOff()
            reject(new SteamAccessError("Steam took too long to sign in. Try again."))
        }, 20_000)
        client.once("loggedOn", () => {
            clearTimeout(timer)
            resolve(client)
        })
        // Stays attached: an error event with no listener would take the server down
        client.on("error", (error: Error & { eresult?: number }) => {
            clearTimeout(timer)
            forget()
            reject(new SteamAccessError(error.eresult === 5 || /token/i.test(error.message) ? "expired" : error.message))
        })
    })
    clients.set(key, { client, ready, lastUsed: Date.now() })
    client.logOn({ refreshToken: session.refreshToken })
    return ready
}

// ---- Workshop -------------------------------------------------------------------------

export type WorkshopDetails = {
    id: string
    title: string
    size: number
    updated: number
    previewUrl: string | null
    manifestId: string | null
}

export class WorkshopError extends Error {}

export async function getWorkshopDetails(id: string): Promise<WorkshopDetails> {
    const body = new URLSearchParams({ itemcount: "1", "publishedfileids[0]": id })
    const response = await fetch("https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/", { method: "POST", body })
    if (!response.ok) throw new WorkshopError("Steam's workshop API didn't respond. Try again in a moment.")
    const json = (await response.json()) as {
        response?: { publishedfiledetails?: Array<Record<string, unknown>> }
    }
    const item = json.response?.publishedfiledetails?.[0]
    if (!item || item.result !== 1) throw new WorkshopError("No public workshop item has that ID.")
    if (item.consumer_app_id !== CS2_APP_ID) throw new WorkshopError("That workshop item isn't for Counter-Strike 2.")

    const manifest = typeof item.hcontent_file === "string" && item.hcontent_file !== "0" ? item.hcontent_file : null
    return {
        id,
        title: typeof item.title === "string" ? item.title : `Workshop item ${id}`,
        size: Number(item.file_size ?? 0),
        updated: Number(item.time_updated ?? 0),
        previewUrl: typeof item.preview_url === "string" && item.preview_url ? item.preview_url : null,
        manifestId: manifest
    }
}

/** Opens one version of a workshop item for reading, with the visitor's own account. */
export async function openWorkshopItem(session: SteamSession, manifestId: string): Promise<WorkshopContent> {
    const client = await getClient(session)
    try {
        await client.getDepotDecryptionKey(CS2_APP_ID, CS2_APP_ID)
    } catch {
        throw new SteamAccessError("Your Steam account needs Counter-Strike 2 in its library to check new workshop maps.")
    }
    const { manifest } = await client.getManifest(CS2_APP_ID, CS2_APP_ID, manifestId, "public")
    const files = manifest.files
        .filter(f => /\.vpk$/i.test(f.filename) && f.chunks.length > 0)
        .map(f => ({
            name: f.filename.replaceAll("\\", "/").split("/").pop() ?? f.filename,
            size: Number(f.size),
            chunks: f.chunks.map(c => ({ id: c.sha, offset: Number(c.offset), length: c.cb_original }))
        }))
    if (files.length === 0) throw new WorkshopError("This workshop item has no VPK files.")

    const key = clientKey(session)
    const fetchChunk = async (sha: string): Promise<Uint8Array> => {
        // Keeps the idle sweep from signing out in the middle of a check
        const cached = clients.get(key)
        if (cached) cached.lastUsed = Date.now()
        let lastError: unknown
        for (let attempt = 0; attempt < 4; attempt++) {
            try {
                return (await client.downloadChunk(CS2_APP_ID, CS2_APP_ID, sha)).chunk
            } catch (error) {
                lastError = error
            }
        }
        throw lastError instanceof Error ? lastError : new Error("Chunk download failed")
    }
    return { files, fetchChunk }
}

export function parseWorkshopId(input: string | null): string | null {
    if (!input) return null
    const trimmed = input.trim()
    if (/^\d{4,20}$/.test(trimmed)) return trimmed
    const match = /[?&]id=(\d{4,20})/.exec(trimmed)
    return match?.[1] ?? null
}

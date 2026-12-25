/**
 * Encrypted, httpOnly cookie holding the visitor's Steam sign-in (refresh token + account name).
 * Sealed with AES-256-GCM using VPK_SESSION_SECRET; without that variable a per-process key is used,
 * so sign-ins last only until the server restarts.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"

export const COOKIE_NAME = "vynd_steam"
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30

export type SteamSession = { refreshToken: string; accountName: string }

let key: Buffer | null = null
function getKey(): Buffer {
    if (key) return key
    const secret = process.env.VPK_SESSION_SECRET
    if (secret && secret.length >= 16) key = createHash("sha256").update(secret).digest()
    else key = randomBytes(32)
    return key
}

export function seal(session: SteamSession): string {
    const iv = randomBytes(12)
    const cipher = createCipheriv("aes-256-gcm", getKey(), iv)
    const body = Buffer.concat([cipher.update(JSON.stringify(session), "utf8"), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")
}

export function unseal(value: string): SteamSession | null {
    try {
        const raw = Buffer.from(value, "base64url")
        const decipher = createDecipheriv("aes-256-gcm", getKey(), raw.subarray(0, 12))
        decipher.setAuthTag(raw.subarray(12, 28))
        const json = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")
        const parsed = JSON.parse(json) as Partial<SteamSession>
        if (typeof parsed.refreshToken !== "string" || typeof parsed.accountName !== "string") return null
        return { refreshToken: parsed.refreshToken, accountName: parsed.accountName }
    } catch {
        return null
    }
}

export function readSession(request: Request): SteamSession | null {
    const header = request.headers.get("cookie") ?? ""
    for (const part of header.split(";")) {
        const [name, ...rest] = part.trim().split("=")
        if (name === COOKIE_NAME) return unseal(rest.join("="))
    }
    return null
}

// Fly and Cloudflare end HTTPS before the request gets here, so production can't go by the URL
const secure = (request: Request) => import.meta.env.PROD || new URL(request.url).protocol === "https:"

export function sessionCookie(request: Request, session: SteamSession): string {
    return `${COOKIE_NAME}=${seal(session)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_SECONDS}${secure(request) ? "; Secure" : ""}`
}

export function clearSessionCookie(request: Request): string {
    return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure(request) ? "; Secure" : ""}`
}

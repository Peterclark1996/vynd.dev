// Minimal typings for the parts of steam-user that vpk check uses.
declare module "steam-user" {
    import { EventEmitter } from "node:events"

    type ManifestChunk = { sha: string; offset: string | number; cb_original: number; cb_compressed: number }
    type ManifestFile = { filename: string; size: string | number; flags: number; chunks: ManifestChunk[]; sha_content: string }
    type Manifest = { files: ManifestFile[] }

    class SteamUser extends EventEmitter {
        constructor(options?: { dataDirectory?: string | null; autoRelogin?: boolean; renewRefreshTokens?: boolean })
        steamID: unknown
        logOn(details: { refreshToken: string }): void
        logOff(): void
        getManifest(appID: number, depotID: number, manifestID: string, branchName: string): Promise<{ manifest: Manifest }>
        getDepotDecryptionKey(appID: number, depotID: number): Promise<{ key: Buffer }>
        downloadChunk(appID: number, depotID: number, chunkSha1: string): Promise<{ chunk: Buffer }>
    }

    export type { Manifest, ManifestChunk, ManifestFile }
    export default SteamUser
}

/// <reference lib="webworker" />
import { analyzeVpk, type Progress, type Report } from "./analyze.ts"
import { decodeBaseAssets } from "./base-assets.ts"
import baseAssetsUrl from "./cs2-base-assets.bin?url"
import type { ByteSource } from "./vpk.ts"
import { groupVpkFiles, VpkError } from "./vpk.ts"

export type WorkerRequest = { files: File[] }
export type WorkerMessage = { type: "progress"; progress: Progress } | { type: "done"; report: Report } | { type: "error"; message: string }

let baseAssets: ReturnType<typeof loadBaseAssets> | null = null

async function loadBaseAssets() {
    try {
        const response = await fetch(baseAssetsUrl)
        if (!response.ok) return null
        return await decodeBaseAssets(new Uint8Array(await response.arrayBuffer()))
    } catch {
        return null
    }
}

const fileSource = (file: File): ByteSource => ({
    name: file.name,
    size: file.size,
    read: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer())
})

const post = (message: WorkerMessage) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(message)

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
    try {
        baseAssets ??= loadBaseAssets()
        const grouped = groupVpkFiles(event.data.files)
        if ("error" in grouped) throw new VpkError(grouped.error)

        const archives = new Map<number, ByteSource>()
        for (const [index, file] of grouped.archives) archives.set(index, fileSource(file))

        const report = await analyzeVpk({
            name: grouped.dir.name,
            dir: fileSource(grouped.dir),
            archives,
            baseAssets: await baseAssets,
            onProgress: progress => post({ type: "progress", progress })
        })
        post({ type: "done", report })
    } catch (error) {
        const message =
            error instanceof VpkError ? error.message : `Something went wrong reading this VPK${error instanceof Error ? ` (${error.message})` : ""}.`
        post({ type: "error", message })
    }
}

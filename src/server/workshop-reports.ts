/**
 * Checks workshop maps on the server and keeps every report in memory, so each version of a map
 * is fetched from Steam once and then served to everyone, signed in or not.
 *
 * Reports are only ever built here, from files read straight from Steam: a report sent in by a
 * browser could be faked. An updated map has a new manifest ID, which retires its old report.
 */

import { promisify } from "node:util"
import { gzip } from "node:zlib"
import { analyzeVpk, type Progress } from "~/routes/vpk-check/-lib/analyze"
import { decodeBaseAssets } from "~/routes/vpk-check/-lib/base-assets"
import baseAssetsData from "~/routes/vpk-check/-lib/cs2-base-assets.bin?url&inline"
import { groupVpkFiles, VpkError } from "~/routes/vpk-check/-lib/vpk"
import { ChunkCache, type ChunkedFile, chunkSource } from "./chunk-source"

const compress = promisify(gzip)

/** Gzipped reports run from a few KB to about 100 KB, so this holds thousands of maps. */
const MAX_BYTES = 128 * 1024 * 1024
/** Chunks are at most 1 MB, so this is also the megabytes one running check can hold. */
const CHUNKS_PER_CHECK = 32

export type WorkshopVersion = { id: string; manifestId: string | null }
export type WorkshopContent = { files: ChunkedFile[]; fetchChunk: (id: string) => Promise<Uint8Array> }

type CachedReport = { manifestId: string; body: Buffer<ArrayBuffer> }
const reports = new Map<string, CachedReport>()
let storedBytes = 0

function drop(id: string) {
    storedBytes -= reports.get(id)?.body.length ?? 0
    reports.delete(id)
}

function store(id: string, report: CachedReport) {
    drop(id)
    reports.set(id, report)
    storedBytes += report.body.length
    // The front of the map is the report nobody has opened for longest
    for (const oldest of reports.keys()) {
        if (storedBytes <= MAX_BYTES || oldest === id) break
        drop(oldest)
    }
}

/** The gzipped JSON report for exactly this version of the map, if it has been checked. */
export function getReport({ id, manifestId }: WorkshopVersion): Buffer<ArrayBuffer> | null {
    const cached = reports.get(id)
    if (!cached || cached.manifestId !== manifestId) return null
    reports.delete(id)
    reports.set(id, cached)
    return cached.body
}

type Job = { progress: Progress; listeners: Set<(progress: Progress) => void>; finished: Promise<void> }
const jobs = new Map<string, Job>()

let baseAssets: ReturnType<typeof decodeBaseAssets> | null = null
const loadBaseAssets = () => {
    baseAssets ??= decodeBaseAssets(new Uint8Array(Buffer.from(baseAssetsData.slice(baseAssetsData.indexOf(",") + 1), "base64")))
    return baseAssets
}

async function run(id: string, manifestId: string, content: WorkshopContent, onProgress: (progress: Progress) => void) {
    const grouped = groupVpkFiles(content.files)
    if ("error" in grouped) throw new VpkError(grouped.error)
    const cache = new ChunkCache(content.fetchChunk, CHUNKS_PER_CHECK)
    const report = await analyzeVpk({
        name: grouped.dir.name,
        dir: chunkSource(grouped.dir, cache),
        archives: new Map([...grouped.archives].map(([index, file]) => [index, chunkSource(file, cache)])),
        baseAssets: await loadBaseAssets(),
        onProgress
    })
    // A failed download would otherwise pass as a damaged file and be remembered as one
    if (cache.failure) throw cache.failure
    store(id, { manifestId, body: await compress(JSON.stringify(report)) })
}

/**
 * Checks one version of a map and stores its report. People asking for the same version at the
 * same time share one check, and it runs to the end even if they leave.
 */
export async function checkWorkshopMap(id: string, manifestId: string, content: WorkshopContent, onProgress: (progress: Progress) => void): Promise<void> {
    const key = `${id}:${manifestId}`
    let job = jobs.get(key)
    if (!job) {
        const listeners: Job["listeners"] = new Set()
        const started: Job = { progress: { phase: "open", done: 0, total: 1 }, listeners, finished: Promise.resolve() }
        started.finished = run(id, manifestId, content, progress => {
            started.progress = progress
            for (const listener of listeners) listener(progress)
        }).finally(() => jobs.delete(key))
        jobs.set(key, started)
        job = started
    }
    onProgress(job.progress)
    job.listeners.add(onProgress)
    try {
        await job.finished
    } finally {
        job.listeners.delete(onProgress)
    }
}

/**
 * Random access to a file that is stored as separately downloadable chunks, the way Steam's
 * depots store workshop files. A VPK check reads only the directory and the compiled resources
 * it scans, so most chunks of a big map (textures, sounds, lightmaps) are never fetched.
 */

import type { ByteSource } from "../routes/vpk-check/-lib/vpk.ts"

export type Chunk = { id: string; offset: number; length: number }
export type ChunkedFile = { name: string; size: number; chunks: Chunk[] }

/** Keeps recently used chunks, so neighbouring reads share one download. */
export class ChunkCache {
    readonly #fetch: (id: string) => Promise<Uint8Array>
    readonly #capacity: number
    readonly #chunks = new Map<string, Promise<Uint8Array>>()
    #lastYield = Date.now()
    /** The first download that failed. The analyzer skips files it can't read, so callers must check this. */
    failure: unknown = null

    constructor(fetch: (id: string) => Promise<Uint8Array>, capacity: number) {
        this.#fetch = fetch
        this.#capacity = capacity
    }

    async get(id: string): Promise<Uint8Array> {
        if (this.failure) throw this.failure
        let chunk = this.#chunks.get(id)
        if (chunk) this.#chunks.delete(id)
        else {
            chunk = this.#fetch(id)
            chunk.catch(error => {
                this.failure ??= error
            })
        }
        // Re-inserting moves it to the back of the map; the front is the least recently used
        this.#chunks.set(id, chunk)
        for (const oldest of this.#chunks.keys()) {
            if (this.#chunks.size <= this.#capacity) break
            this.#chunks.delete(oldest)
        }
        // Cached reads never leave the microtask queue; let other requests run now and then
        if (Date.now() - this.#lastYield > 25) {
            await new Promise(resolve => setImmediate(resolve))
            this.#lastYield = Date.now()
        }
        return chunk
    }
}

export function chunkSource(file: ChunkedFile, cache: ChunkCache): ByteSource {
    const chunks = [...file.chunks].sort((a, b) => a.offset - b.offset)

    /** Index of the chunk holding `position` */
    const find = (position: number) => {
        let low = 0
        let high = chunks.length - 1
        while (low < high) {
            const middle = (low + high + 1) >> 1
            if ((chunks[middle] as Chunk).offset <= position) low = middle
            else high = middle - 1
        }
        return low
    }

    return {
        name: file.name,
        size: file.size,
        async read(offset, length) {
            const end = Math.min(file.size, offset + length)
            if (end <= offset) return new Uint8Array(0)
            const out = new Uint8Array(end - offset)
            const needed: Chunk[] = []
            for (let i = find(offset); i < chunks.length && (chunks[i] as Chunk).offset < end; i++) needed.push(chunks[i] as Chunk)
            await Promise.all(
                needed.map(async chunk => {
                    const bytes = await cache.get(chunk.id)
                    const from = Math.max(offset, chunk.offset)
                    const to = Math.min(end, chunk.offset + bytes.length)
                    if (to > from) out.set(bytes.subarray(from - chunk.offset, to - chunk.offset), from - offset)
                })
            )
            return out
        }
    }
}

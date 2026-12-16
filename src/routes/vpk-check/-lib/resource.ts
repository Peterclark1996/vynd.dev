/**
 * Compiled Source 2 resource (`*_c`) reader: header, block table and the external
 * reference list (RERL), which names every resource this file needs at load time.
 */

export type ResourceBlock = { type: string; offset: number; size: number }

export type ResourceHeader = {
    fileSize: number
    version: number
    blocks: ResourceBlock[]
}

const HEADER_VERSION = 12

/** Parses the header and block table. `head` must start at byte 0 of the file. Returns null when it isn't a resource. */
export function parseResourceHeader(head: Uint8Array): ResourceHeader | null {
    if (head.length < 16) return null
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength)
    const fileSize = view.getUint32(0, true)
    const headerVersion = view.getUint16(4, true)
    if (headerVersion !== HEADER_VERSION) return null
    const version = view.getUint16(6, true)
    const blockOffset = view.getUint32(8, true)
    const blockCount = view.getUint32(12, true)
    if (blockCount > 64) return null

    let pos = 8 + blockOffset
    if (pos + blockCount * 12 > head.length) return null

    const blocks: ResourceBlock[] = []
    for (let i = 0; i < blockCount; i++) {
        const type = String.fromCharCode(head[pos] as number, head[pos + 1] as number, head[pos + 2] as number, head[pos + 3] as number)
        const offset = pos + 4 + view.getUint32(pos + 4, true)
        const size = view.getUint32(pos + 8, true)
        blocks.push({ type, offset, size })
        pos += 12
    }

    return { fileSize, version, blocks }
}

/** Bytes needed to parse the block table, given the first 16 bytes. */
export function resourceHeaderLength(first16: Uint8Array): number {
    const view = new DataView(first16.buffer, first16.byteOffset, first16.byteLength)
    const blockOffset = view.getUint32(8, true)
    const blockCount = view.getUint32(12, true)
    return 8 + blockOffset + Math.min(blockCount, 64) * 12
}

const decoder = new TextDecoder()

/** Parses a RERL block (block bytes only, offsets relative to the block start). */
export function parseExternalReferences(block: Uint8Array): string[] {
    if (block.length < 8) return []
    const view = new DataView(block.buffer, block.byteOffset, block.byteLength)
    const offset = view.getUint32(0, true)
    const count = view.getUint32(4, true)
    const names: string[] = []
    let pos = offset // relative to the offset field at 0
    for (let i = 0; i < count; i++) {
        if (pos + 16 > block.length) break
        const nameField = pos + 8
        const nameStart = nameField + view.getUint32(nameField, true)
        let end = block.indexOf(0, nameStart)
        if (end < 0) end = block.length
        const name = decoder.decode(block.subarray(nameStart, end))
        if (name) names.push(name)
        pos += 16
    }
    return names
}

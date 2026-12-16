/**
 * Valve Pak (VPK) v1/v2 directory reader.
 *
 * A VPK is either a single self-contained file (what Hammer/the addon compiler writes)
 * or a `_dir.vpk` plus numbered `_000.vpk`, `_001.vpk`... archives (what Steam downloads).
 * Only the directory tree is parsed up front; file bytes are read lazily through a `ByteSource`.
 */

export type ByteSource = {
    name: string
    size: number
    read(offset: number, length: number): Promise<Uint8Array>
}

export type VpkEntry = {
    /** Full lowercase path with forward slashes, e.g. `materials/foo/bar.vmat_c` */
    path: string
    /** Extension without the dot, e.g. `vmat_c`. Empty for files without one. */
    ext: string
    /** Total size in bytes (preload + archive data) */
    size: number
    crc: number
    archiveIndex: number
    offset: number
    length: number
    preload: Uint8Array | null
}

export type VpkArchive = {
    version: number
    entries: VpkEntry[]
    /** Size of the directory file */
    dirSize: number
    /** Archive indices referenced by entries that were not supplied */
    missingArchives: number[]
    read(entry: VpkEntry, offset?: number, length?: number): Promise<Uint8Array>
}

export class VpkError extends Error {}

const SIGNATURE = 0x55aa1234
const EMBEDDED = 0x7fff
const TERMINATOR = 0xffff

export async function openVpk(dir: ByteSource, archives: Map<number, ByteSource>): Promise<VpkArchive> {
    if (dir.size < 12) throw new VpkError(`${dir.name} is too small to be a VPK.`)

    const head = await dir.read(0, Math.min(dir.size, 28))
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength)
    if (view.getUint32(0, true) !== SIGNATURE) throw new VpkError(`${dir.name} is not a VPK file (wrong signature).`)

    const version = view.getUint32(4, true)
    if (version !== 1 && version !== 2) throw new VpkError(`${dir.name} is VPK version ${version}, which isn't supported.`)

    const treeSize = view.getUint32(8, true)
    const headerSize = version === 2 ? 28 : 12
    if (headerSize + treeSize > dir.size) throw new VpkError(`${dir.name} is truncated: its directory runs past the end of the file.`)

    const tree = await dir.read(headerSize, treeSize)
    const treeView = new DataView(tree.buffer, tree.byteOffset, tree.byteLength)
    const decoder = new TextDecoder()
    let pos = 0

    const readString = () => {
        const start = pos
        while (pos < tree.length && tree[pos] !== 0) pos++
        if (pos >= tree.length) throw new VpkError(`${dir.name} has a corrupt directory tree.`)
        const value = decoder.decode(tree.subarray(start, pos))
        pos++
        return value
    }

    const entries: VpkEntry[] = []
    const dataStart = headerSize + treeSize
    const seenArchives = new Set<number>()

    for (;;) {
        const ext = readString()
        if (ext === "") break
        for (;;) {
            const folder = readString()
            if (folder === "") break
            for (;;) {
                const file = readString()
                if (file === "") break
                if (pos + 18 > tree.length) throw new VpkError(`${dir.name} has a corrupt directory tree.`)

                const crc = treeView.getUint32(pos, true)
                const preloadBytes = treeView.getUint16(pos + 4, true)
                const archiveIndex = treeView.getUint16(pos + 6, true)
                const offset = treeView.getUint32(pos + 8, true)
                const length = treeView.getUint32(pos + 12, true)
                const terminator = treeView.getUint16(pos + 16, true)
                pos += 18
                if (terminator !== TERMINATOR) throw new VpkError(`${dir.name} has a corrupt directory entry.`)

                const preload = preloadBytes > 0 ? tree.slice(pos, pos + preloadBytes) : null
                pos += preloadBytes

                const extPart = ext === " " ? "" : ext
                const folderPart = folder === " " ? "" : `${folder}/`
                const path = `${folderPart}${file}${extPart ? `.${extPart}` : ""}`.toLowerCase().replaceAll("\\", "/")

                if (length > 0) seenArchives.add(archiveIndex)

                entries.push({
                    path,
                    ext: extPart.toLowerCase(),
                    size: preloadBytes + length,
                    crc,
                    archiveIndex,
                    offset: archiveIndex === EMBEDDED ? dataStart + offset : offset,
                    length,
                    preload
                })
            }
        }
    }

    const missingArchives = [...seenArchives].filter(i => i !== EMBEDDED && !archives.has(i)).sort((a, b) => a - b)

    const read = async (entry: VpkEntry, offset = 0, length = entry.size - offset): Promise<Uint8Array> => {
        const end = Math.min(entry.size, offset + length)
        if (end <= offset) return new Uint8Array(0)
        const holder = entry.archiveIndex === EMBEDDED ? dir : archives.get(entry.archiveIndex)
        if (holder && entry.offset + entry.length > holder.size) throw new VpkError(`${entry.path} runs past the end of ${holder.name}.`)
        const out = new Uint8Array(end - offset)
        const preloadLength = entry.preload?.length ?? 0
        let written = 0

        if (entry.preload && offset < preloadLength) {
            const part = entry.preload.subarray(offset, Math.min(preloadLength, end))
            out.set(part, 0)
            written = part.length
        }

        if (written < out.length) {
            if (!holder) throw new VpkError(`Archive ${String(entry.archiveIndex).padStart(3, "0")} is needed to read ${entry.path}.`)
            const dataOffset = Math.max(0, offset - preloadLength)
            const bytes = await holder.read(entry.offset + dataOffset, out.length - written)
            out.set(bytes, written)
        }

        return out
    }

    return { version, entries, dirSize: dir.size, missingArchives, read }
}

/** Splits a set of picked files into the directory file and its numbered archives. */
export function groupVpkFiles<T extends { name: string }>(files: T[]): { dir: T; archives: Map<number, T> } | { error: string } {
    const vpks = files.filter(f => f.name.toLowerCase().endsWith(".vpk"))
    if (vpks.length === 0) return { error: "No .vpk file was picked." }

    const numbered = new Map<number, T>()
    const dirs: T[] = []
    for (const file of vpks) {
        const match = /_(\d{3})\.vpk$/i.exec(file.name)
        if (match?.[1]) numbered.set(Number(match[1]), file)
        else dirs.push(file)
    }

    const dirFile = dirs.find(f => /_dir\.vpk$/i.test(f.name)) ?? dirs[0]
    if (!dirFile) return { error: "Numbered archives (_000.vpk…) need their _dir.vpk picked alongside them." }
    if (dirs.length > 1 && !/_dir\.vpk$/i.test(dirFile.name)) return { error: "Pick one VPK at a time (or one _dir.vpk with its numbered archives)." }

    return { dir: dirFile, archives: numbered }
}

/**
 * Reads a CS2 addon VPK and produces a report: issues (errors and warnings),
 * size by category, per-map breakdown and a sized file tree.
 *
 * Runs in a Web Worker in the browser and directly under Node for tests and scripts.
 */

import { isBinaryKV3, type KV3Object, type KV3Value, parseKV3 } from "./kv3.ts"
import { parseExternalReferences, parseResourceHeader, type ResourceHeader, resourceHeaderLength } from "./resource.ts"
import { type ByteSource, openVpk, type VpkArchive, type VpkEntry, VpkError } from "./vpk.ts"

// ---- Report shape ------------------------------------------------------------

export type Severity = "error" | "warning"

export type IssueKind = "missing-archive" | "first-map" | "missing-model" | "missing-material" | "music-volume" | "unreadable" | "unused" | "source-file"

export type IssueItem = {
    /** What the issue is about: a file path, a referenced asset or a soundevent name */
    subject: string
    size?: number
    /** Files that reference the subject, or the file the subject lives in */
    context?: string[]
}

export type IssueGroup = {
    kind: IssueKind
    severity: Severity
    items: IssueItem[]
    /** Sum of item sizes, where sizes apply */
    size?: number
}

export type CategoryKey = "sounds" | "lighting" | "nav" | "geometry" | "models" | "materials" | "textures" | "particles" | "ui" | "scripts" | "source" | "other"

export type CategoryTotal = { key: CategoryKey; size: number; count: number }

export type MapSummary = {
    name: string
    size: number
    lighting: number
    nav: number
    geometry: number
    files: number
}

/** One kind of problem among a tree node's files */
export type TreeIssue = {
    kind: IssueKind
    severity: Severity
    /** How many of the node's files have it, and their total size */
    files: number
    size: number
    /** On a file: the missing assets or soundevents behind the mark */
    subjects?: string[]
}

export type TreeNode = {
    name: string
    size: number
    files: number
    /** Problems among this node's files, errors first */
    issues?: TreeIssue[]
    /** True for a nested .vpk that was opened and shown as a folder */
    archive?: boolean
    children?: TreeNode[]
}

export type Notice = "no-map" | "base-unavailable" | "unused-skipped"

export type Report = {
    name: string
    /** Bytes on disk across the picked files */
    diskSize: number
    /** Number of files, with nested map VPKs expanded */
    fileCount: number
    vpkVersion: number
    groups: IssueGroup[]
    errorCount: number
    warningCount: number
    categories: CategoryTotal[]
    maps: MapSummary[]
    tree: TreeNode
    notices: Notice[]
    baseAssets: { count: number; label: string } | null
}

export type Progress = { phase: "open" | "scan" | "check"; done: number; total: number }

export type AnalyzeInput = {
    name: string
    dir: ByteSource
    archives: Map<number, ByteSource>
    /** Lowercase paths (without `_c`) of models and materials that ship with CS2 */
    baseAssets: { paths: Set<string>; label: string } | null
    onProgress?: (progress: Progress) => void
}

// ---- Classification -----------------------------------------------------------

/** Compiled types never read for references: leaves of the dependency graph, or too large to be worth it. */
const SKIP_SCAN = new Set(["vtex_c", "vsnd_c", "vvis_c", "vanim_c", "vmorf_c", "vnmclip_c", "vseq_c"])
/** Compiled types whose DATA block is read for string references, beyond their RERL. */
const SKIP_DATA = new Set(["vmdl_c", "vmesh_c", "vphys_c", "vwnod_c", "vagrp_c", "vrman_c"])
const MAX_DATA_SCAN = 16 * 1024 * 1024

/** Types that are only ever loaded because something else references them. */
const DEPENDENT = new Set(["vmdl_c", "vmat_c", "vtex_c", "vsnd_c", "vpcf_c"])

const SOURCE_EXTS = new Set([
    "vmap",
    "vmdl",
    "vmat",
    "vpcf",
    "vsndevts",
    "vtex",
    "vpost",
    "vsmart",
    "tga",
    "psd",
    "exr",
    "hdr",
    "fbx",
    "obj",
    "dmx",
    "smd",
    "blend",
    "max",
    "ma",
    "mb",
    "wav",
    "mp3",
    "flac",
    "ogg"
])

const REF_EXTS = "vmdl|vmat|vtex|vsnd|vpcf|vpost|vsndevts|vdata|vsmart|vnmgraph|vjs|vts|vxml|vcss|vsvg|vmesh|vphys|vents|vwrld|vrman"
const WHOLE_REF = new RegExp(`^[a-z0-9_\\-/\\\\.]+\\.(?:${REF_EXTS})(?:_c)?$`, "i")
const RAW_REF = new RegExp(`[a-z0-9_\\-/\\\\.]+\\.(?:${REF_EXTS})(?:_c)?`, "gi")

const SPAWN_CLASS = /^info_player_(?:counter)?terrorist$/i

const normalizeRef = (ref: string) => {
    let r = ref.trim().toLowerCase().replaceAll("\\", "/")
    while (r.startsWith("/") || r.startsWith("./")) r = r.startsWith("/") ? r.slice(1) : r.slice(2)
    if (r.endsWith("_c")) r = r.slice(0, -2)
    return r
}

const refExt = (ref: string) => ref.slice(ref.lastIndexOf(".") + 1)

const isLighting = (path: string) =>
    path.includes("/lightmaps/") ||
    path.includes("/cubemaps/") ||
    path.includes("light_probe") ||
    path.includes("lightmap_query_data") ||
    path.startsWith("_bakeresourcecache/")

export function categorize(path: string, ext: string, inMapArchive: boolean): CategoryKey {
    if (ext === "nav") return "nav"
    if (isLighting(path)) return "lighting"
    if (SOURCE_EXTS.has(ext)) return "source"
    if (ext === "vsnd_c" || ext === "vsndevts_c" || ext === "vsndstck_c" || ext === "vmix_c") return "sounds"
    if (path.startsWith("panorama/") || ext === "vxml_c" || ext === "vcss_c" || ext === "vsvg_c") return "ui"
    if (
        inMapArchive ||
        (path.startsWith("maps/") && path.split("/").length > 2) ||
        ext === "vmap_c" ||
        ext === "vwrld_c" ||
        ext === "vwnod_c" ||
        ext === "vents_c"
    ) {
        return "geometry"
    }
    if (ext === "vpcf_c") return "particles"
    if (ext === "vtex_c") return "textures"
    if (ext === "vmat_c" || ext === "vcompmat_c") return "materials"
    if (/^v(mdl|mesh|phys|anim|agrp|seq|morf|nmskel|nmgraph|nmclip)_c$/.test(ext)) return "models"
    if (/^v(ts|js|data|pulse|post|smart)_c$/.test(ext) || ext === "cfg" || ext === "txt" || ext === "kv3" || ext === "json") return "scripts"
    return "other"
}

// ---- Internals -----------------------------------------------------------------

type FileRecord = {
    entry: VpkEntry
    archive: VpkArchive
    /** Path inside its own archive, used for references */
    path: string
    /** Path shown to people; nested files are prefixed with their map archive */
    display: string
    /** The nested map archive this file lives in, if any */
    container: string | null
    category: CategoryKey
    hard: string[]
    soft: string[]
    /** On an entity file that was read: whether it holds a CT or T spawnpoint */
    hasSpawn?: boolean
    /** Problems found in this file, each with the assets or events behind it */
    issues?: Map<IssueKind, Set<string>>
}

type SoundEvent = { file: string; values: KV3Object }

const nestedSource = (archive: VpkArchive, entry: VpkEntry): ByteSource => ({
    name: entry.path,
    size: entry.size,
    read: (offset, length) => archive.read(entry, offset, length)
})

async function pool<T>(items: T[], concurrency: number, work: (item: T) => Promise<void>, onDone: () => void) {
    let next = 0
    const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (next < items.length) {
            const item = items[next++] as T
            await work(item)
            onDone()
        }
    })
    await Promise.all(runners)
}

function collectStrings(value: KV3Value, out: string[]) {
    if (typeof value === "string") out.push(value)
    else if (Array.isArray(value)) for (const v of value) collectStrings(v, out)
    else if (value && typeof value === "object" && !("blob" in value && Object.keys(value).length === 1)) {
        for (const v of Object.values(value as KV3Object)) collectStrings(v, out)
    }
}

const latin1 = new TextDecoder("latin1")

async function scanResource(record: FileRecord, soundEvents: SoundEvent[]): Promise<boolean> {
    const { entry, archive, path } = record
    const first = await archive.read(entry, 0, Math.min(entry.size, 64 * 1024))
    if (first.length < 16) return false
    const headerLength = resourceHeaderLength(first)
    let head = first
    if (headerLength > first.length && headerLength <= entry.size) head = await archive.read(entry, 0, headerLength)
    const header: ResourceHeader | null = parseResourceHeader(head)
    if (!header) return false

    const readBlock = (offset: number, size: number): Promise<Uint8Array> => {
        if (offset + size <= first.length) return Promise.resolve(first.subarray(offset, offset + size))
        return archive.read(entry, offset, size)
    }

    const rerl = header.blocks.find(b => b.type === "RERL")
    if (rerl && rerl.size > 0) {
        const bytes = await readBlock(rerl.offset, rerl.size)
        record.hard = parseExternalReferences(bytes).map(normalizeRef)
    }

    const data = header.blocks.find(b => b.type === "DATA")
    if (data && data.size >= 4 && data.size <= MAX_DATA_SCAN && !SKIP_DATA.has(entry.ext)) {
        const bytes = await readBlock(data.offset, data.size)
        const magic = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true)
        const soft = new Set<string>()

        if (isBinaryKV3(magic)) {
            const doc = parseKV3(bytes)
            const strings = entry.ext === "vents_c" ? valuesOnly(doc.root) : doc.strings
            for (const s of strings) if (WHOLE_REF.test(s)) soft.add(normalizeRef(s))

            if (entry.ext === "vents_c") record.hasSpawn = strings.some(s => SPAWN_CLASS.test(s))

            if (entry.ext === "vsndevts_c" && doc.root && typeof doc.root === "object" && !Array.isArray(doc.root)) {
                for (const [name, values] of Object.entries(doc.root as KV3Object)) {
                    if (values && typeof values === "object" && !Array.isArray(values) && !("blob" in values)) {
                        soundEvents.push({ file: record.display, values: Object.assign(Object.create(null), values, { __name: name }) })
                    }
                }
            }
        } else {
            for (const match of latin1.decode(bytes).matchAll(RAW_REF)) soft.add(normalizeRef(match[0]))
        }

        soft.delete(normalizeRef(path))
        record.soft = [...soft]
    }

    return true
}

function valuesOnly(root: KV3Value): string[] {
    const out: string[] = []
    collectStrings(root, out)
    return out
}

const isFalse = (v: KV3Value | undefined) => v === false || v === 0 || (typeof v === "string" && /^(false|0)$/i.test(v.trim()))

function checkMusicEvents(events: SoundEvent[]): IssueItem[] {
    const byName = new Map<string, SoundEvent>()
    for (const e of events) byName.set(String(e.values.__name).toLowerCase(), e)

    const resolve = (event: SoundEvent, key: string): KV3Value | undefined => {
        let current: SoundEvent | undefined = event
        const seen = new Set<SoundEvent>()
        while (current && !seen.has(current)) {
            seen.add(current)
            if (key in current.values) return current.values[key]
            const base: KV3Value | undefined = current.values.base
            current = typeof base === "string" ? byName.get(base.toLowerCase()) : undefined
        }
        return undefined
    }

    const items: IssueItem[] = []
    for (const event of events) {
        const type = resolve(event, "type")
        const convar = resolve(event, "volume_convar")
        if (typeof type !== "string" || type.toLowerCase() !== "csgo_music") continue
        if (typeof convar !== "string" || convar.toLowerCase() !== "snd_musicvolume") continue
        if (isFalse(resolve(event, "use_mode_music_volume"))) continue
        items.push({ subject: String(event.values.__name), context: [event.file] })
    }
    return items
}

/**
 * CS2 loads the first map alphabetically. Returns that map when it has neither CT nor T spawnpoints, which
 * usually means a skybox sorts ahead of the real map. A map with spawns for just one team can be deliberate.
 *
 * Only maps directly in `maps/` count: working addons keep skyboxes in folders such as `maps/prefabs/`.
 */
function checkFirstMap(records: FileRecord[]): { item: IssueItem; files: FileRecord[] } | null {
    const maps = new Map<string, FileRecord[]>()
    // A map VPK that couldn't be opened is still a map, so it is matched by its own path
    for (const r of records) {
        const name = /^maps\/([^/]+)\.(?:vpk|vmap_c)$/.exec(r.container ?? r.path)?.[1]
        if (name) maps.set(name, [])
    }
    for (const r of records) {
        const name = r.container ? /^maps\/([^/]+)\.vpk$/.exec(r.container)?.[1] : /^maps\/([^/]+)[/.]/.exec(r.path)?.[1]
        if (name) maps.get(name)?.push(r)
    }

    const [first, ...others] = [...maps.keys()].sort()
    if (first === undefined) return null
    const entityFiles = (name: string) => (maps.get(name) ?? []).filter(r => r.entry.ext === "vents_c")
    const entities = entityFiles(first)
    // An entity file that couldn't be read may be the one holding the spawns
    if (entities.length === 0 || entities.some(r => r.hasSpawn !== false)) return null

    const playable = others.filter(name => entityFiles(name).some(r => r.hasSpawn))
    const files = maps.get(first)?.filter(r => r.entry.ext === "vmap_c") ?? []
    return { item: { subject: `${first}.vmap`, ...(playable.length ? { context: playable.map(name => `${name}.vmap`) } : {}) }, files }
}

// ---- Tree ------------------------------------------------------------------------

type MutableNode = { name: string; size: number; files: number; issues: Map<IssueKind, TreeIssue>; archive?: boolean; children: Map<string, MutableNode> }

const SEVERITY: Record<IssueKind, Severity> = {
    "missing-archive": "error",
    "first-map": "error",
    "missing-model": "error",
    "missing-material": "error",
    "music-volume": "error",
    unreadable: "warning",
    unused: "warning",
    "source-file": "warning"
}

const bySeverity = (a: { severity: Severity }, b: { severity: Severity }) => Number(a.severity === "warning") - Number(b.severity === "warning")

function buildTree(name: string, records: FileRecord[], archiveSizes: Map<string, number>): TreeNode {
    const root: MutableNode = { name, size: 0, files: 0, issues: new Map(), children: new Map() }

    const descend = (node: MutableNode, part: string, archive = false) => {
        let child = node.children.get(part)
        if (!child) {
            child = { name: part, size: 0, files: 0, issues: new Map(), children: new Map(), archive }
            node.children.set(part, child)
        }
        return child
    }

    const add = (node: MutableNode, r: FileRecord, isFile: boolean) => {
        node.size += r.entry.size
        node.files++
        for (const [kind, subjects] of r.issues ?? []) {
            const issue = node.issues.get(kind) ?? { kind, severity: SEVERITY[kind], files: 0, size: 0 }
            issue.files++
            issue.size += r.entry.size
            if (isFile && subjects.size > 0) issue.subjects = [...subjects].sort()
            node.issues.set(kind, issue)
        }
    }

    for (const r of records) {
        const parts = r.container ? [...r.container.split("/"), ...r.path.split("/")] : r.path.split("/")
        const containerDepth = r.container ? r.container.split("/").length : -1
        let node = root
        add(node, r, false)
        parts.forEach((part, i) => {
            node = descend(node, part, i === containerDepth - 1)
            add(node, r, i === parts.length - 1)
        })
    }

    // A nested archive's own size includes its directory and padding; show what it takes on disk
    const fixArchiveSizes = (node: MutableNode, prefix: string) => {
        for (const child of node.children.values()) {
            const path = prefix ? `${prefix}/${child.name}` : child.name
            const onDisk = archiveSizes.get(path)
            if (child.archive && onDisk !== undefined) {
                const overhead = onDisk - child.size
                if (overhead > 0) {
                    let n: MutableNode | undefined = root
                    for (const part of path.split("/").slice(0, -1)) {
                        n.size += overhead
                        n = n.children.get(part)
                        if (!n) break
                    }
                    if (n) n.size += overhead
                    child.size = onDisk
                }
            }
            fixArchiveSizes(child, path)
        }
    }
    fixArchiveSizes(root, "")

    const freeze = (node: MutableNode): TreeNode => {
        const children = [...node.children.values()].map(freeze).sort((a, b) => b.size - a.size || a.name.localeCompare(b.name))
        return {
            name: node.name,
            size: node.size,
            files: node.files,
            ...(node.issues.size ? { issues: [...node.issues.values()].sort(bySeverity) } : {}),
            ...(node.archive ? { archive: true } : {}),
            ...(children.length ? { children } : {})
        }
    }

    return freeze(root)
}

// ---- Main ------------------------------------------------------------------------

export async function analyzeVpk(input: AnalyzeInput): Promise<Report> {
    const { onProgress } = input
    onProgress?.({ phase: "open", done: 0, total: 1 })

    const outer = await openVpk(input.dir, input.archives)
    const records: FileRecord[] = []
    const archiveSizes = new Map<string, number>()
    const notices: Notice[] = []
    const groups: IssueGroup[] = []

    if (outer.missingArchives.length > 0) {
        groups.push({
            kind: "missing-archive",
            severity: "error",
            items: outer.missingArchives.map(i => ({ subject: input.dir.name.replace(/_dir\.vpk$/i, `_${String(i).padStart(3, "0")}.vpk`) }))
        })
    }

    const readable = (entry: VpkEntry) => entry.length === 0 || entry.archiveIndex === 0x7fff || input.archives.has(entry.archiveIndex)

    for (const entry of outer.entries) {
        if (entry.ext === "vpk" && readable(entry)) {
            try {
                const inner = await openVpk(nestedSource(outer, entry), new Map())
                archiveSizes.set(entry.path, entry.size)
                for (const e of inner.entries) {
                    records.push({
                        entry: e,
                        archive: inner,
                        path: e.path,
                        display: `${entry.path}/${e.path}`,
                        container: entry.path,
                        category: categorize(e.path, e.ext, true),
                        hard: [],
                        soft: []
                    })
                }
                continue
            } catch (error) {
                if (!(error instanceof VpkError)) throw error
            }
        }
        records.push({
            entry,
            archive: outer,
            path: entry.path,
            display: entry.path,
            container: null,
            category: categorize(entry.path, entry.ext, false),
            hard: [],
            soft: []
        })
    }

    // Index every file by its reference name (compiled files drop their `_c`)
    const index = new Map<string, FileRecord>()
    for (const r of records) index.set(normalizeRef(r.path), r)

    // Read references out of every compiled resource
    const scannable = records.filter(r => r.entry.ext.endsWith("_c") && !SKIP_SCAN.has(r.entry.ext) && (r.container !== null || readable(r.entry)))
    const unreadable: IssueItem[] = []
    const soundEvents: SoundEvent[] = []
    let done = 0
    onProgress?.({ phase: "scan", done, total: scannable.length })

    await pool(
        scannable,
        8,
        async record => {
            try {
                await scanResource(record, soundEvents)
            } catch {
                unreadable.push({ subject: record.display, size: record.entry.size })
            }
        },
        () => {
            done++
            if (done % 16 === 0 || done === scannable.length) onProgress?.({ phase: "scan", done, total: scannable.length })
        }
    )

    onProgress?.({ phase: "check", done: 0, total: 1 })

    const mark = (r: FileRecord | undefined, kind: IssueKind, subject?: string) => {
        if (!r) return
        r.issues ??= new Map()
        const subjects = r.issues.get(kind) ?? new Set()
        if (subject) subjects.add(subject)
        r.issues.set(kind, subjects)
    }

    const firstMap = checkFirstMap(records)
    if (firstMap) {
        groups.push({ kind: "first-map", severity: "error", items: [firstMap.item] })
        for (const file of firstMap.files) mark(file, "first-map")
    }

    // Reachability: which files load because the map, soundevents, UI or scripts lead to them
    const hasMap = records.some(r => r.entry.ext === "vmap_c") || records.some(r => r.entry.ext === "vpk" && r.path.startsWith("maps/"))
    if (!hasMap) notices.push("no-map")

    const isCandidate = (r: FileRecord) =>
        DEPENDENT.has(r.entry.ext) && r.container === null && !r.path.startsWith("maps/") && !r.path.startsWith("panorama/") && !isLighting(r.path)

    const complete = unreadable.length === 0 && outer.missingArchives.length === 0
    let reached: Set<FileRecord> | null = null
    if (hasMap && complete) {
        const seen = new Set<FileRecord>()
        const queue = records.filter(r => !isCandidate(r))
        for (const r of queue) seen.add(r)
        while (queue.length) {
            const r = queue.pop() as FileRecord
            for (const ref of [...r.hard, ...r.soft]) {
                const target = index.get(ref)
                if (target && !seen.has(target)) {
                    seen.add(target)
                    queue.push(target)
                }
            }
        }
        reached = seen
    } else if (hasMap) notices.push("unused-skipped")

    // Missing models and materials (only from files that actually load)
    const base = input.baseAssets
    if (!base) notices.push("base-unavailable")
    else {
        const missing = new Map<string, Set<string>>()
        for (const r of records) {
            if (reached && !reached.has(r)) continue
            const refs = r.entry.ext === "vents_c" ? [...r.hard, ...r.soft] : r.hard
            for (const ref of refs) {
                const ext = refExt(ref)
                if (ext !== "vmdl" && ext !== "vmat") continue
                if (index.has(ref) || base.paths.has(ref)) continue
                let from = missing.get(ref)
                if (!from) {
                    from = new Set()
                    missing.set(ref, from)
                }
                from.add(r.display)
                mark(r, ext === "vmdl" ? "missing-model" : "missing-material", ref)
            }
        }
        const toItems = (ext: string) =>
            [...missing]
                .filter(([ref]) => refExt(ref) === ext)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([subject, from]) => ({ subject, context: [...from].sort() }))
        const models = toItems("vmdl")
        const materials = toItems("vmat")
        if (models.length) groups.push({ kind: "missing-model", severity: "error", items: models })
        if (materials.length) groups.push({ kind: "missing-material", severity: "error", items: materials })
    }

    if (reached) {
        const unused = records
            .filter(r => isCandidate(r) && !reached.has(r))
            .sort((a, b) => b.entry.size - a.entry.size)
            .map(r => {
                mark(r, "unused")
                return { subject: r.display, size: r.entry.size }
            })
        if (unused.length) groups.push({ kind: "unused", severity: "warning", items: unused, size: unused.reduce((s, i) => s + i.size, 0) })
    }

    if (unreadable.length) {
        groups.push({ kind: "unreadable", severity: "warning", items: unreadable })
        for (const item of unreadable)
            mark(
                records.find(r => r.display === item.subject),
                "unreadable"
            )
    }

    // Music soundevents without use_mode_music_volume = false
    const music = checkMusicEvents(soundEvents)
    if (music.length) {
        groups.push({ kind: "music-volume", severity: "error", items: music })
        for (const item of music)
            for (const file of item.context ?? [])
                mark(
                    records.find(r => r.display === file),
                    "music-volume",
                    item.subject
                )
    }

    // Uncompiled source files shipped in the VPK
    const sources = records
        .filter(r => r.category === "source")
        .sort((a, b) => b.entry.size - a.entry.size)
        .map(r => {
            mark(r, "source-file")
            return { subject: r.display, size: r.entry.size }
        })
    if (sources.length) groups.push({ kind: "source-file", severity: "warning", items: sources, size: sources.reduce((s, i) => s + i.size, 0) })

    // Sizes
    const categoryTotals = new Map<CategoryKey, CategoryTotal>()
    for (const r of records) {
        const total = categoryTotals.get(r.category) ?? { key: r.category, size: 0, count: 0 }
        total.size += r.entry.size
        total.count++
        categoryTotals.set(r.category, total)
    }

    const maps: MapSummary[] = []
    const mapNames = new Set<string>()
    for (const r of records) if (r.entry.ext === "vmap_c") mapNames.add(r.path.replace(/^maps\//, "").replace(/\.vmap_c$/, ""))
    for (const name of [...mapNames].sort()) {
        const own = records.filter(
            r => r.container === `maps/${name}.vpk` || r.path === `maps/${name}.vmap_c` || r.path === `maps/${name}.nav` || r.path.startsWith(`maps/${name}/`)
        )
        const sum = (rs: FileRecord[]) => rs.reduce((s, r) => s + r.entry.size, 0)
        maps.push({
            name,
            size: archiveSizes.get(`maps/${name}.vpk`) ?? sum(own),
            lighting: sum(own.filter(r => r.category === "lighting")),
            nav: sum(own.filter(r => r.category === "nav")),
            geometry: sum(own.filter(r => r.category === "geometry")),
            files: own.length
        })
    }

    groups.sort(bySeverity)

    const diskSize = input.dir.size + [...input.archives.values()].reduce((s, a) => s + a.size, 0)

    return {
        name: input.name,
        diskSize,
        fileCount: records.length,
        vpkVersion: outer.version,
        groups,
        errorCount: groups.filter(g => g.severity === "error").reduce((s, g) => s + g.items.length, 0),
        warningCount: groups.filter(g => g.severity === "warning").reduce((s, g) => s + g.items.length, 0),
        categories: [...categoryTotals.values()].sort((a, b) => b.size - a.size),
        maps,
        tree: buildTree(input.name, records, archiveSizes),
        notices,
        baseAssets: base ? { count: base.paths.size, label: base.label } : null
    }
}

/** Parses the text of cs2-base-assets.bin (already decompressed). */
export function parseBaseAssets(text: string): { paths: Set<string>; label: string } {
    const lines = text.split("\n")
    const header = lines[0]?.startsWith("#") ? lines.shift()?.slice(1).trim() : ""
    const paths = new Set<string>()
    for (const line of lines) if (line) paths.add(line)
    return { paths, label: header ?? "" }
}

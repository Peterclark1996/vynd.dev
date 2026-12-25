import type { CategoryKey, IssueKind, Notice, TreeIssue } from "../-lib/analyze"

const UNITS = ["KB", "MB", "GB"]

/** Sizes in 1024-based units, labelled the way Windows Explorer labels them. */
export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    let value = bytes / 1024
    let unit = 0
    while (value >= 1024 && unit < UNITS.length - 1) {
        value /= 1024
        unit++
    }
    return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${UNITS[unit]}`
}

export const formatCount = (n: number) => n.toLocaleString("en-US")

export const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`

export const percent = (part: number, whole: number) => {
    if (whole <= 0 || part <= 0) return "0%"
    const p = (part / whole) * 100
    return p < 1 ? "<1%" : `${Math.round(p)}%`
}

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
    sounds: "Sounds",
    lighting: "Lighting",
    nav: "Nav mesh",
    geometry: "Map geometry",
    models: "Models",
    materials: "Materials",
    textures: "Textures",
    particles: "Particles",
    ui: "UI (Panorama)",
    scripts: "Scripts and config",
    source: "Uncompiled sources",
    other: "Other"
}

export const CATEGORY_HINTS: Record<CategoryKey, string> = {
    sounds: "Compiled sounds and soundevents",
    lighting: "Lightmaps, cubemaps and light probes",
    nav: "Bot navigation mesh",
    geometry: "World nodes, physics, visibility and entities",
    models: "Models, meshes, physics and animation",
    materials: "Material definitions",
    textures: "Textures outside the baked lighting",
    particles: "Particle systems",
    ui: "Panorama layouts, styles and images",
    scripts: "Scripts, post-processing, configs and text",
    source: "Files the game never loads",
    other: "Everything else"
}

/** Categories that always appear in the summary, even at zero. */
export const ALWAYS_SHOWN: CategoryKey[] = ["sounds", "lighting", "nav"]

type GroupCopy = { title: string; summary: string | ((subject: string) => string); fix: string; itemContext?: string }

export const GROUP_COPY: Record<IssueKind, GroupCopy> = {
    "missing-archive": {
        title: "Missing archive files",
        summary: "This VPK's directory points into numbered archives that weren't picked, so the files inside them couldn't be checked.",
        fix: "Pick the _dir.vpk together with every numbered _000.vpk, _001.vpk… archive."
    },
    "first-map": {
        title: "The map that loads has no spawnpoints",
        summary: map =>
            `CS2 loads the first map alphabetically, which is ${map}. It has no CT or T spawnpoints. Are you sure ${map} is the map that should be loaded?`,
        fix: "Rename your maps so the main one comes first alphabetically, then recompile.",
        itemContext: "Spawnpoints found in"
    },
    "missing-model": {
        title: "Missing models",
        summary: "Referenced by the map but in neither this VPK nor CS2. Loading the map can crash.",
        fix: "Add the model to your addon and recompile, or remove whatever references it.",
        itemContext: "Referenced by"
    },
    "missing-material": {
        title: "Missing materials",
        summary: "Referenced by the map but in neither this VPK nor CS2. Loading the map can crash.",
        fix: "Add the material to your addon and recompile, or remove whatever references it.",
        itemContext: "Referenced by"
    },
    "music-volume": {
        title: "Music events missing use_mode_music_volume",
        summary:
            'These csgo_music soundevents set volume_convar = "snd_musicvolume" but not use_mode_music_volume = false. Without it, music volume is broken.',
        fix: "Add this line to each event in your .vsndevts file, then recompile:",
        itemContext: "In"
    },
    unreadable: {
        title: "Files that couldn't be read",
        summary: "These compiled files look damaged, so what they reference wasn't checked.",
        fix: "Recompile them, or re-export the VPK."
    },
    unused: {
        title: "Unused files",
        summary: "Nothing in the map, its soundevents, UI or scripts loads these. They only add to the download.",
        fix: "Delete them from your addon's content folder and recompile."
    },
    "source-file": {
        title: "Uncompiled source files",
        summary: "Source files the game can't load. They only add to the download.",
        fix: "Leave source files out of the VPK; only compiled files (ending in _c) are needed."
    }
}

type TipCopy = {
    file: (subjects: number) => string
    folder: (files: number) => string
    fileText: string
    folderText: (files: number) => string
    showSize?: boolean
}

/** What a mark in the file tree means, worded for one file or for the files inside a folder. */
const TIP_COPY: Record<IssueKind, TipCopy> = {
    "missing-archive": {
        file: () => "Missing archive file",
        folder: n => plural(n, "missing archive file"),
        fileText: "The numbered archive holding this file wasn't picked.",
        folderText: () => "The numbered archives holding these files weren't picked."
    },
    "first-map": {
        file: () => "Loads first, but has no spawnpoints",
        folder: () => "The map that loads has no spawnpoints",
        fileText: "CS2 loads the first map alphabetically. This one has no CT or T spawnpoints.",
        folderText: () => "CS2 loads the first map alphabetically. The one in here has no CT or T spawnpoints."
    },
    "missing-model": {
        file: n => (n === 1 ? "Uses a missing model" : `Uses ${formatCount(n)} missing models`),
        folder: n => `${plural(n, "file")} ${n === 1 ? "uses" : "use"} missing models`,
        fileText: "Not in this VPK or in CS2. Loading the map can crash.",
        folderText: () => "The models aren't in this VPK or in CS2. Loading the map can crash."
    },
    "missing-material": {
        file: n => (n === 1 ? "Uses a missing material" : `Uses ${formatCount(n)} missing materials`),
        folder: n => `${plural(n, "file")} ${n === 1 ? "uses" : "use"} missing materials`,
        fileText: "Not in this VPK or in CS2. Loading the map can crash.",
        folderText: () => "The materials aren't in this VPK or in CS2. Loading the map can crash."
    },
    "music-volume": {
        file: n => (n === 1 ? "Music event missing a setting" : `${formatCount(n)} music events missing a setting`),
        folder: n => `${plural(n, "file")} with music events missing a setting`,
        fileText: "Needs use_mode_music_volume = false.",
        folderText: () => "The events need use_mode_music_volume = false."
    },
    unreadable: {
        file: () => "Couldn't be read",
        folder: n => `${plural(n, "file")} couldn't be read`,
        fileText: "This file looks damaged, so what it references wasn't checked.",
        folderText: n => (n === 1 ? "It looks damaged, so what it references wasn't checked." : "They look damaged, so what they reference wasn't checked.")
    },
    unused: {
        file: () => "Unused file",
        folder: n => plural(n, "unused file"),
        fileText: "Nothing in the map, its soundevents, UI or scripts loads this. It only adds to the download.",
        folderText: n =>
            n === 1
                ? "Nothing in the map, its soundevents, UI or scripts loads it. It only adds to the download."
                : "Nothing in the map, its soundevents, UI or scripts loads them. They only add to the download.",
        showSize: true
    },
    "source-file": {
        file: () => "Uncompiled source file",
        folder: n => plural(n, "uncompiled source file"),
        fileText: "The game can't load this. It only adds to the download.",
        folderText: n => (n === 1 ? "The game can't load it. It only adds to the download." : "The game can't load them. They only add to the download."),
        showSize: true
    }
}

export function tipCopy(issue: TreeIssue, isFolder: boolean): { title: string; text: string } {
    const copy = TIP_COPY[issue.kind]
    if (!isFolder) return { title: copy.file(issue.subjects?.length ?? 1), text: copy.fileText }
    const size = copy.showSize ? ` · ${formatBytes(issue.size)}` : ""
    return { title: copy.folder(issue.files) + size, text: copy.folderText(issue.files) }
}

export const NOTICE_COPY: Record<Notice, string> = {
    "no-map": "There's no compiled map in this VPK, so the unused-file check was skipped.",
    "base-unavailable": "CS2's asset list couldn't be loaded, so missing models and materials weren't checked.",
    "unused-skipped": "Some files couldn't be read, so the unused-file check was skipped."
}

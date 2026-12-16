/**
 * Builds src/routes/vpk-check/-lib/cs2-base-assets.bin: the gzipped list of every model and material
 * that ships with CS2, which vpk check uses to tell base-game references from missing ones.
 *
 * Usage: npm run base-assets -- "<path to Counter-Strike Global Offensive/game>"
 * Re-run after CS2 updates that add or remove models or materials.
 */

import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import zlib from "node:zlib"

const root = path.resolve(import.meta.dirname, "..")
const { openVpk } = await import(pathToFileURL(path.join(root, "src/routes/vpk-check/-lib/vpk.ts")).href)

const game = process.argv[2] ?? "C:/Program Files (x86)/Steam/steamapps/common/Counter-Strike Global Offensive/game"
const paks = ["csgo/pak01_dir.vpk", "core/pak01_dir.vpk"].map(p => path.join(game, p))

const fileSource = file => {
    const fd = fs.openSync(file, "r")
    const size = fs.fstatSync(fd).size
    return {
        name: path.basename(file),
        size,
        read(offset, length) {
            const buffer = Buffer.alloc(length)
            fs.readSync(fd, buffer, 0, length, offset)
            return Promise.resolve(new Uint8Array(buffer.buffer, buffer.byteOffset, length))
        }
    }
}

const paths = new Set()
for (const pak of paks) {
    const vpk = await openVpk(fileSource(pak), new Map())
    for (const entry of vpk.entries) {
        if (entry.ext === "vmdl_c" || entry.ext === "vmat_c") paths.add(entry.path.slice(0, -2))
    }
}

const inf = fs.readFileSync(path.join(game, "csgo/steam.inf"), "utf8")
const patch = /PatchVersion=(.+)/.exec(inf)?.[1]?.trim() ?? "unknown"
const date = /VersionDate=(.+)/.exec(inf)?.[1]?.trim() ?? ""

const text = `# CS2 ${patch}${date ? ` (${date})` : ""}\n${[...paths].sort().join("\n")}\n`
const out = path.join(root, "src/routes/vpk-check/-lib/cs2-base-assets.bin")
fs.writeFileSync(out, zlib.gzipSync(text, { level: 9 }))

// biome-ignore lint/suspicious/noConsole: CLI output
console.log(`Wrote ${paths.size} paths for CS2 ${patch} to ${path.relative(root, out)}`)

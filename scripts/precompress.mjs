/** Writes a Brotli copy next to every built text file, so the server never compresses while someone waits. */

import { readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { promisify } from "node:util"
import { brotliCompress, constants } from "node:zlib"

const compress = promisify(brotliCompress)
const root = join(import.meta.dirname, "../dist/client")

const entries = await readdir(root, { recursive: true, withFileTypes: true })
const files = entries.filter(entry => entry.isFile() && /\.(html|js|css|svg|json|txt|xml)$/.test(entry.name))

await Promise.all(
    files.map(async file => {
        const path = join(file.parentPath, file.name)
        const body = await readFile(path)
        const packed = await compress(body, { params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY } })
        if (packed.length < body.length) await writeFile(`${path}.br`, packed)
    })
)

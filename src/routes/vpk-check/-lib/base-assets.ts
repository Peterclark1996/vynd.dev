import { parseBaseAssets } from "./analyze.ts"

/** Decodes cs2-base-assets.bin. Some hosts serve it already decompressed, so it is only gunzipped when it is still gzip. */
export async function decodeBaseAssets(bytes: Uint8Array<ArrayBuffer>) {
    const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b
    const text = isGzip ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text() : new TextDecoder().decode(bytes)
    return parseBaseAssets(text)
}

/**
 * Binary KeyValues3 reader (versions 0–5), ported from ValveResourceFormat's BinaryKV3.
 * Binary blobs are not decompressed (nothing here needs their contents); they decode to `KV3Blob`.
 */

import { decompress as zstdDecompress } from "fzstd"
import { lz4DecodeBlock } from "./lz4.ts"

export type KV3Blob = { blob: number }
export type KV3Value = null | boolean | number | bigint | string | KV3Blob | KV3Value[] | KV3Object
export type KV3Object = { [key: string]: KV3Value }

export type KV3Document = {
    root: KV3Value
    /** Every string in the document's string table (keys and values). */
    strings: string[]
}

const MAGIC0 = 0x03564b56
const SIGNATURE = 0x4b563300
const TEXT_MAGIC = 0x2d2d213c // "<!--"

export const isBinaryKV3 = (magic: number) => magic === MAGIC0 || (magic & 0xffffff00) >>> 0 === SIGNATURE

const T = {
    NULL: 1,
    BOOLEAN: 2,
    INT64: 3,
    UINT64: 4,
    DOUBLE: 5,
    STRING: 6,
    BINARY_BLOB: 7,
    ARRAY: 8,
    OBJECT: 9,
    ARRAY_TYPED: 10,
    INT32: 11,
    UINT32: 12,
    BOOLEAN_TRUE: 13,
    BOOLEAN_FALSE: 14,
    INT64_ZERO: 15,
    INT64_ONE: 16,
    DOUBLE_ZERO: 17,
    DOUBLE_ONE: 18,
    FLOAT: 19,
    INT16: 20,
    UINT16: 21,
    INT8: 22,
    UINT8: 23,
    ARRAY_TYPE_BYTE_LENGTH: 24,
    ARRAY_TYPE_AUXILIARY_BUFFER: 25,
    UINT32_ZERO: 26,
    UINT32_ONE: 27
} as const
type T = (typeof T)[keyof typeof T]

const Compression = { None: 0, Lz4: 1, Zstd: 2 } as const
type Compression = (typeof Compression)[keyof typeof Compression]

/** A forward-only cursor over one typed lane (1, 2, 4 or 8 byte values). */
class Lane {
    private pos = 0
    private readonly view: DataView
    private readonly bytes: Uint8Array
    constructor(bytes: Uint8Array) {
        this.bytes = bytes
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    }
    u8() {
        return this.view.getUint8(this.pos++)
    }
    i8() {
        return this.view.getInt8(this.pos++)
    }
    i16() {
        const v = this.view.getInt16(this.pos, true)
        this.pos += 2
        return v
    }
    u16() {
        const v = this.view.getUint16(this.pos, true)
        this.pos += 2
        return v
    }
    i32() {
        const v = this.view.getInt32(this.pos, true)
        this.pos += 4
        return v
    }
    u32() {
        const v = this.view.getUint32(this.pos, true)
        this.pos += 4
        return v
    }
    f32() {
        const v = this.view.getFloat32(this.pos, true)
        this.pos += 4
        return v
    }
    i64() {
        const v = this.view.getBigInt64(this.pos, true)
        this.pos += 8
        return v
    }
    u64() {
        const v = this.view.getBigUint64(this.pos, true)
        this.pos += 8
        return v
    }
    f64() {
        const v = this.view.getFloat64(this.pos, true)
        this.pos += 8
        return v
    }
    take(n: number) {
        const v = this.bytes.subarray(this.pos, this.pos + n)
        this.pos += n
        return v
    }
    get offset() {
        return this.pos
    }
}

const EMPTY: Uint8Array = new Uint8Array(0)

// Sizes and counts come from the file, and workshop files are parsed on the server: refuse absurd ones
const MAX_BUFFER = 256 * 1024 * 1024
const MAX_VALUES = 20_000_000
let valuesLeft = MAX_VALUES

function allocate(size: number): Uint8Array {
    if (size < 0 || size > MAX_BUFFER) throw new Error("KV3: buffer too large")
    return new Uint8Array(size)
}

/** Charges a list's length to the document's budget before it is read. */
function spend(count: number): number {
    valuesLeft -= Math.max(0, count)
    if (valuesLeft < 0) throw new Error("KV3: too many values")
    return count
}

type Buffers = { b1: Lane; b2: Lane; b4: Lane; b8: Lane }
type Context = {
    version: number
    types: Lane
    objectLengths: Lane | null
    strings: string[]
    buffer: Buffers
    aux: Buffers
}

const int64ToValue = (v: bigint): number | bigint => (v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v)

const decoder = new TextDecoder()

function readStrings(bytes: Uint8Array, count: number): { strings: string[]; length: number } {
    const strings: string[] = new Array(spend(count))
    let pos = 0
    for (let i = 0; i < count; i++) {
        let end = bytes.indexOf(0, pos)
        if (end < 0) end = bytes.length
        strings[i] = decoder.decode(bytes.subarray(pos, end))
        pos = end + 1
    }
    return { strings, length: pos }
}

/**
 * The first zstd frame of `input`. Some files add a frame for their blobs, which nothing here needs. It is
 * often empty, and fzstd rejects empty frames.
 */
function firstZstdFrame(input: Uint8Array): Uint8Array {
    const descriptor = input[4] ?? 0
    const singleSegment = (descriptor >> 5) & 1
    const dictionaryIdSize = [0, 1, 2, 4][descriptor & 3] as number
    const contentSizeSize = [singleSegment, 2, 4, 8][descriptor >> 6] as number
    let end = 5 + (singleSegment ? 0 : 1) + dictionaryIdSize + contentSizeSize

    for (let last = false; !last && end + 3 <= input.length; ) {
        const block = (input[end] as number) | ((input[end + 1] as number) << 8) | ((input[end + 2] as number) << 16)
        const isRepeatedByte = ((block >> 1) & 3) === 1
        end += 3 + (isRepeatedByte ? 1 : block >> 3)
        last = (block & 1) === 1
    }
    const hasChecksum = (descriptor >> 2) & 1
    return input.subarray(0, end + (hasChecksum ? 4 : 0))
}

function decompress(method: Compression, input: Uint8Array, size: number): Uint8Array {
    if (method === Compression.None) return input.subarray(0, size)
    if (method === Compression.Lz4) {
        const out = allocate(size)
        const written = lz4DecodeBlock(input, out)
        if (written !== size) throw new Error(`KV3: LZ4 produced ${written} of ${size} bytes`)
        return out
    }
    if (size === 0) return EMPTY
    return zstdDecompress(firstZstdFrame(input), allocate(size))
}

const align = (offset: number, n: number) => (offset + n - 1) & ~(n - 1)

export function parseKV3(data: Uint8Array): KV3Document {
    valuesLeft = MAX_VALUES
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    const magic = view.getUint32(0, true)
    if (magic === MAGIC0) return parseVersion0(data, view)
    if (magic === TEXT_MAGIC) throw new Error("KV3: text KV3 is not handled here")
    if ((magic & 0xffffff00) >>> 0 !== SIGNATURE) throw new Error("KV3: not binary KV3")
    const version = magic & 0xff
    if (version < 1 || version > 5) throw new Error(`KV3: unsupported version ${version}`)

    let p = 4 + 16 // magic + format guid
    const u32 = () => {
        const v = view.getUint32(p, true)
        p += 4
        return v
    }
    const i32 = () => {
        const v = view.getInt32(p, true)
        p += 4
        return v
    }
    const u16 = () => {
        const v = view.getUint16(p, true)
        p += 2
        return v
    }

    const method = u32()
    if (method !== Compression.None && method !== Compression.Lz4 && method !== Compression.Zstd) {
        throw new Error(`KV3: unsupported compression ${method}`)
    }
    const compression = method as Compression

    let countBytes1 = 0
    let countBytes2 = 0
    let countBytes4 = 0
    let countBytes8 = 0
    let countTypes = 0
    let sizeUncompressedTotal = 0
    let sizeCompressedTotal = 0
    let sizeBinaryBlobs = 0
    let sizeUncompressedBuffer1 = 0
    let sizeCompressedBuffer1 = 0
    let sizeUncompressedBuffer2 = 0
    let sizeCompressedBuffer2 = 0
    let countBytes1Buffer2 = 0
    let countBytes2Buffer2 = 0
    let countBytes4Buffer2 = 0
    let countBytes8Buffer2 = 0
    let countObjectsBuffer2 = 0

    if (version === 1) {
        countBytes1 = i32()
        countBytes4 = i32()
        countBytes8 = i32()
        sizeUncompressedTotal = i32()
    } else {
        u16() // compression dictionary id
        u16() // compression frame size
        countBytes1 = i32()
        countBytes4 = i32()
        countBytes8 = i32()
        countTypes = i32()
        u16() // countObjects
        u16() // countArrays
        sizeUncompressedTotal = i32()
        sizeCompressedTotal = i32()
        i32() // countBlocks
        sizeBinaryBlobs = i32()
    }
    if (version >= 4) {
        countBytes2 = i32()
        i32() // size of block compressed sizes
    }
    if (version >= 5) {
        sizeUncompressedBuffer1 = i32()
        sizeCompressedBuffer1 = i32()
        sizeUncompressedBuffer2 = i32()
        sizeCompressedBuffer2 = i32()
        countBytes1Buffer2 = i32()
        countBytes2Buffer2 = i32()
        countBytes4Buffer2 = i32()
        countBytes8Buffer2 = i32()
        i32() // countNodes
        countObjectsBuffer2 = i32()
        i32() // countArrays
        i32() // countArrayElements
    } else {
        sizeUncompressedBuffer1 = sizeUncompressedTotal
        sizeCompressedBuffer1 = version === 1 ? data.length - p : sizeCompressedTotal
    }

    // Before v5, zstd stores buffer + blobs as consecutive frames decompressed together
    const sizeDecompressedBuffer1 = version < 5 && compression === Compression.Zstd ? sizeUncompressedBuffer1 + sizeBinaryBlobs : sizeUncompressedBuffer1

    const compressed1 = compression === Compression.None ? data.subarray(p, p + sizeUncompressedBuffer1) : data.subarray(p, p + sizeCompressedBuffer1)
    p += compression === Compression.None ? sizeUncompressedBuffer1 : sizeCompressedBuffer1
    const buffer1 = decompress(compression, compressed1, sizeDecompressedBuffer1).subarray(0, sizeUncompressedBuffer1)

    let offset = 0
    const slice = (start: number, end: number) => buffer1.subarray(start, end)
    let b1 = EMPTY
    let b2 = EMPTY
    let b4 = EMPTY
    let b8 = EMPTY
    if (countBytes1 > 0) {
        b1 = slice(offset, offset + countBytes1)
        offset += countBytes1
    }
    if (countBytes2 > 0) {
        offset = align(offset, 2)
        b2 = slice(offset, offset + countBytes2 * 2)
        offset += countBytes2 * 2
    }
    if (countBytes4 > 0) {
        offset = align(offset, 4)
        b4 = slice(offset, offset + countBytes4 * 4)
        offset += countBytes4 * 4
    }
    if (countBytes8 > 0) {
        offset = align(offset, 8)
        b8 = slice(offset, offset + countBytes8 * 8)
        offset += countBytes8 * 8
    } else if (version < 5) {
        offset = align(offset, 8)
    }

    const b4Lane = new Lane(b4)
    const countStrings = b4Lane.i32()
    const buffer1Lanes: Buffers = { b1: new Lane(b1), b2: new Lane(b2), b4: b4Lane, b8: new Lane(b8) }

    let strings: string[]
    let types: Lane
    let objectLengths: Lane | null = null
    let mainBuffer: Buffers

    if (version >= 5) {
        // In v5 the string table opens buffer 1's byte lane; what follows is the auxiliary buffer
        const r = readStrings(b1, countStrings)
        strings = r.strings
        buffer1Lanes.b1.take(r.length)

        const compressed2 = compression === Compression.None ? data.subarray(p, p + sizeUncompressedBuffer2) : data.subarray(p, p + sizeCompressedBuffer2)
        p += compression === Compression.None ? sizeUncompressedBuffer2 : sizeCompressedBuffer2
        const buffer2 = decompress(compression, compressed2, sizeUncompressedBuffer2)

        let o = countObjectsBuffer2 * 4
        objectLengths = new Lane(buffer2.subarray(0, o))
        let c1 = EMPTY
        let c2 = EMPTY
        let c4 = EMPTY
        let c8 = EMPTY
        if (countBytes1Buffer2 > 0) {
            c1 = buffer2.subarray(o, o + countBytes1Buffer2)
            o += countBytes1Buffer2
        }
        if (countBytes2Buffer2 > 0) {
            o = align(o, 2)
            c2 = buffer2.subarray(o, o + countBytes2Buffer2 * 2)
            o += countBytes2Buffer2 * 2
        }
        if (countBytes4Buffer2 > 0) {
            o = align(o, 4)
            c4 = buffer2.subarray(o, o + countBytes4Buffer2 * 4)
            o += countBytes4Buffer2 * 4
        }
        if (countBytes8Buffer2 > 0) {
            o = align(o, 8)
            c8 = buffer2.subarray(o, o + countBytes8Buffer2 * 8)
            o += countBytes8Buffer2 * 8
        }
        types = new Lane(buffer2.subarray(o, o + countTypes))
        mainBuffer = { b1: new Lane(c1), b2: new Lane(c2), b4: new Lane(c4), b8: new Lane(c8) }
    } else {
        const stringsStart = offset
        const r = readStrings(buffer1.subarray(offset), countStrings)
        strings = r.strings
        offset += r.length
        const typesLength = version === 1 ? sizeUncompressedTotal - offset - 4 : countTypes - offset + stringsStart
        types = new Lane(buffer1.subarray(offset, offset + typesLength))
        mainBuffer = buffer1Lanes
    }

    const ctx: Context = { version, types, objectLengths, strings, buffer: mainBuffer, aux: buffer1Lanes }
    const root = readTyped(ctx, ctx.buffer)
    return { root, strings }
}

function readType(ctx: Context): [T, number] {
    let b = ctx.types.u8()
    let flag = 0
    if (ctx.version >= 3) {
        if (b & 0x80) flag = ctx.types.u8()
        if (b & 0x40) ctx.types.u8()
        b &= 0x3f
    } else {
        if (b & 0x80) flag = ctx.types.u8()
        b &= 0x7f
    }
    return [b as T, flag]
}

function readTyped(ctx: Context, lane: Buffers): KV3Value {
    const [type] = readType(ctx)
    return readValue(ctx, type, lane)
}

const str = (ctx: Context, id: number) => (id >= 0 && id < ctx.strings.length ? (ctx.strings[id] as string) : "")

function readValue(ctx: Context, type: T, lane: Buffers): KV3Value {
    const buffer = ctx.buffer
    switch (type) {
        case T.NULL:
            return null
        case T.BOOLEAN_TRUE:
            return true
        case T.BOOLEAN_FALSE:
            return false
        case T.INT64_ZERO:
        case T.DOUBLE_ZERO:
        case T.UINT32_ZERO:
            return 0
        case T.INT64_ONE:
        case T.DOUBLE_ONE:
        case T.UINT32_ONE:
            return 1
        case T.BOOLEAN:
            return lane.b1.u8() !== 0
        case T.INT8:
            return lane.b1.i8()
        case T.UINT8:
            return lane.b1.u8()
        case T.INT16:
            return lane.b2.i16()
        case T.UINT16:
            return lane.b2.u16()
        case T.INT32:
            return lane.b4.i32()
        case T.UINT32:
            return lane.b4.u32()
        case T.FLOAT:
            return lane.b4.f32()
        case T.INT64:
            return int64ToValue(lane.b8.i64())
        case T.UINT64:
            return int64ToValue(lane.b8.u64())
        case T.DOUBLE:
            return lane.b8.f64()
        case T.STRING:
            return str(ctx, buffer.b4.i32())
        case T.BINARY_BLOB: {
            if (ctx.version < 2) {
                const length = buffer.b4.i32()
                if (length > 0) buffer.b1.take(length)
                return { blob: Math.max(0, length) }
            }
            return { blob: -1 }
        }
        case T.ARRAY: {
            const length = spend(buffer.b4.i32())
            const out: KV3Value[] = new Array(length)
            for (let i = 0; i < length; i++) out[i] = readTyped(ctx, buffer)
            return out
        }
        case T.ARRAY_TYPED:
        case T.ARRAY_TYPE_BYTE_LENGTH:
        case T.ARRAY_TYPE_AUXILIARY_BUFFER: {
            const length = spend(type === T.ARRAY_TYPED ? buffer.b4.i32() : buffer.b1.u8())
            const [subType] = readType(ctx)
            const elementLane = type === T.ARRAY_TYPE_AUXILIARY_BUFFER ? ctx.aux : buffer
            const out: KV3Value[] = new Array(length)
            for (let i = 0; i < length; i++) out[i] = readValue(ctx, subType, elementLane)
            return out
        }
        case T.OBJECT: {
            const length = spend(ctx.version >= 5 && ctx.objectLengths ? ctx.objectLengths.i32() : buffer.b4.i32())
            const out: KV3Object = Object.create(null)
            for (let i = 0; i < length; i++) {
                const name = str(ctx, buffer.b4.i32())
                out[name] = readTyped(ctx, buffer)
            }
            return out
        }
        default:
            throw new Error(`KV3: unknown node type ${type}`)
    }
}

// ---- Version 0 ("VKV\x03") -------------------------------------------------

const guidHex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")
// Encoding GUIDs as raw little-endian .NET Guid bytes
const ENC_BINARY = "00058618d8f7c140ad8275a48267e714"
const ENC_LZ4 = "8a344768a1635c4fa19753806fd9b119"

class Reader {
    pos = 0
    private readonly view: DataView
    private readonly bytes: Uint8Array
    constructor(bytes: Uint8Array) {
        this.bytes = bytes
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    }
    u8() {
        return this.view.getUint8(this.pos++)
    }
    i32() {
        const v = this.view.getInt32(this.pos, true)
        this.pos += 4
        return v
    }
    u32() {
        const v = this.view.getUint32(this.pos, true)
        this.pos += 4
        return v
    }
    i64() {
        const v = this.view.getBigInt64(this.pos, true)
        this.pos += 8
        return v
    }
    u64() {
        const v = this.view.getBigUint64(this.pos, true)
        this.pos += 8
        return v
    }
    f64() {
        const v = this.view.getFloat64(this.pos, true)
        this.pos += 8
        return v
    }
    cstring() {
        let end = this.bytes.indexOf(0, this.pos)
        if (end < 0) end = this.bytes.length
        const s = decoder.decode(this.bytes.subarray(this.pos, end))
        this.pos = end + 1
        return s
    }
}

function parseVersion0(data: Uint8Array, view: DataView): KV3Document {
    const encoding = guidHex(data.subarray(4, 20))
    let body: Uint8Array
    if (encoding === ENC_LZ4) {
        const size = view.getInt32(36, true)
        body = allocate(size)
        lz4DecodeBlock(data.subarray(40), body)
    } else if (encoding === ENC_BINARY) {
        body = data.subarray(36)
    } else {
        throw new Error("KV3: unsupported legacy encoding")
    }

    const r = new Reader(body)
    const count = spend(r.u32())
    const strings: string[] = []
    for (let i = 0; i < count; i++) strings.push(r.cstring())
    const s = (id: number) => (id >= 0 && id < strings.length ? (strings[id] as string) : "")

    const readType = (): T => {
        const b = r.u8()
        if (b & 0x80) r.u8()
        return (b & 0x7f) as T
    }

    const readValue = (type: T): KV3Value => {
        switch (type) {
            case T.NULL:
                return null
            case T.BOOLEAN:
                return r.u8() !== 0
            case T.BOOLEAN_TRUE:
                return true
            case T.BOOLEAN_FALSE:
                return false
            case T.INT64_ZERO:
            case T.DOUBLE_ZERO:
                return 0
            case T.INT64_ONE:
            case T.DOUBLE_ONE:
                return 1
            case T.INT64:
                return int64ToValue(r.i64())
            case T.UINT64:
                return int64ToValue(r.u64())
            case T.INT32:
                return r.i32()
            case T.UINT32:
                return r.u32()
            case T.DOUBLE:
                return r.f64()
            case T.STRING:
                return s(r.i32())
            case T.BINARY_BLOB: {
                const length = r.i32()
                r.pos += length
                return { blob: length }
            }
            case T.ARRAY: {
                const length = spend(r.i32())
                const out: KV3Value[] = []
                for (let i = 0; i < length; i++) out.push(readValue(readType()))
                return out
            }
            case T.ARRAY_TYPED: {
                const length = spend(r.i32())
                const sub = readType()
                const out: KV3Value[] = []
                for (let i = 0; i < length; i++) out.push(readValue(sub))
                return out
            }
            case T.OBJECT: {
                const length = spend(r.i32())
                const out: KV3Object = Object.create(null)
                for (let i = 0; i < length; i++) {
                    const name = s(r.i32())
                    out[name] = readValue(readType())
                }
                return out
            }
            default:
                throw new Error(`KV3: unknown legacy node type ${type}`)
        }
    }

    const root = readValue(readType())
    return { root, strings }
}

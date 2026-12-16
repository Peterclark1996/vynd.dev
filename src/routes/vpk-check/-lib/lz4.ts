/**
 * LZ4 block decoder. Decodes `input` into `output` starting at `outPos`; matches may reach back
 * into bytes already in `output` before `outPos`, which is how chained frames share history.
 * Returns the position after the last byte written.
 */
export function lz4DecodeBlock(input: Uint8Array, output: Uint8Array, outPos = 0): number {
    let ip = 0
    let op = outPos
    const inEnd = input.length

    while (ip < inEnd) {
        const token = input[ip++] as number

        let literalLength = token >>> 4
        if (literalLength === 15) {
            let b = 255
            while (b === 255 && ip < inEnd) {
                b = input[ip++] as number
                literalLength += b
            }
        }

        if (literalLength > 0) {
            if (ip + literalLength > inEnd || op + literalLength > output.length) throw new Error("LZ4: literal run out of bounds")
            output.set(input.subarray(ip, ip + literalLength), op)
            ip += literalLength
            op += literalLength
        }

        if (ip >= inEnd) break

        const matchOffset = (input[ip] as number) | ((input[ip + 1] as number) << 8)
        ip += 2
        if (matchOffset === 0 || matchOffset > op) throw new Error("LZ4: invalid match offset")

        let matchLength = token & 15
        if (matchLength === 15) {
            let b = 255
            while (b === 255 && ip < inEnd) {
                b = input[ip++] as number
                matchLength += b
            }
        }
        matchLength += 4

        if (op + matchLength > output.length) throw new Error("LZ4: match out of bounds")
        let from = op - matchOffset
        if (matchOffset >= matchLength) {
            output.copyWithin(op, from, from + matchLength)
            op += matchLength
        } else {
            for (let i = 0; i < matchLength; i++) output[op++] = output[from++] as number
        }
    }

    return op
}

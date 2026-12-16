import { useCallback, useEffect, useRef, useState } from "react"
import type { CheckMessage } from "~/routes/api/workshop/check"
import type { Report } from "../-lib/analyze"
import type { WorkerMessage, WorkerRequest } from "../-lib/worker"

export type WorkshopDetails = {
    id: string
    title: string
    size: number
    updated: number
    previewUrl: string | null
    manifestId: string | null
    /** Someone has already checked this version, so its report opens without a sign-in */
    checked: boolean
}

export type Source = { kind: "files"; names: string[] } | { kind: "workshop"; details: WorkshopDetails }

export type Phase =
    | { kind: "idle" }
    | { kind: "working"; label: string; step: "connect" | "open" | "scan" | "check"; done: number; total: number }
    | { kind: "report"; report: Report; source: Source }
    | { kind: "error"; message: string; source?: Source }

export type SteamState = { status: "unknown" } | { status: "signed-out" } | { status: "signed-in"; accountName: string }

export type WorkshopLookup =
    | { status: "idle" }
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "needs-signin"; details: WorkshopDetails }

async function readError(response: Response, fallback: string) {
    try {
        const body = (await response.json()) as { error?: string }
        return body.error ?? fallback
    } catch {
        return fallback
    }
}

/** The stored report for a version of a map, or null when that version hasn't been checked. */
async function fetchReport(id: string, manifestId: string | null, signal: AbortSignal): Promise<Report | null> {
    const response = await fetch(`/api/workshop/report?id=${id}&manifest=${manifestId}`, { signal })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(await readError(response, "Couldn't load this map's report."))
    return (await response.json()) as Report
}

/** Yields each line of a streamed response as parsed JSON. */
async function* readMessages(body: ReadableStream<Uint8Array<ArrayBuffer>>): AsyncGenerator<CheckMessage> {
    const reader = body.pipeThrough(new TextDecoderStream()).getReader()
    let pending = ""
    for (;;) {
        const { done, value } = await reader.read()
        if (done) return
        const lines = (pending + value).split("\n")
        pending = lines.pop() ?? ""
        for (const line of lines) if (line) yield JSON.parse(line) as CheckMessage
    }
}

export function useVpkCheck() {
    const [phase, setPhase] = useState<Phase>({ kind: "idle" })
    const [steam, setSteam] = useState<SteamState>({ status: "unknown" })
    const [lookup, setLookup] = useState<WorkshopLookup>({ status: "idle" })
    const worker = useRef<Worker | null>(null)
    const abort = useRef<AbortController | null>(null)

    useEffect(() => {
        let live = true
        fetch("/api/steam/session")
            .then(r => r.json() as Promise<{ signedIn: boolean; accountName?: string }>)
            .then(s => {
                if (live) setSteam(s.signedIn && s.accountName ? { status: "signed-in", accountName: s.accountName } : { status: "signed-out" })
            })
            .catch(() => live && setSteam({ status: "signed-out" }))
        return () => {
            live = false
        }
    }, [])

    useEffect(
        () => () => {
            worker.current?.terminate()
            abort.current?.abort()
        },
        []
    )

    const stop = useCallback(() => {
        worker.current?.terminate()
        worker.current = null
        abort.current?.abort()
        abort.current = null
    }, [])

    const analyze = useCallback((files: File[], source: Source, label: string) => {
        worker.current?.terminate()
        const w = new Worker(new URL("../-lib/worker.ts", import.meta.url), { type: "module" })
        worker.current = w
        setPhase({ kind: "working", label, step: "open", done: 0, total: 1 })
        w.onmessage = (event: MessageEvent<WorkerMessage>) => {
            const message = event.data
            if (message.type === "progress") {
                setPhase({ kind: "working", label, step: message.progress.phase, done: message.progress.done, total: message.progress.total })
            } else {
                w.terminate()
                if (worker.current === w) worker.current = null
                setPhase(message.type === "done" ? { kind: "report", report: message.report, source } : { kind: "error", message: message.message, source })
            }
        }
        w.onerror = () => {
            w.terminate()
            setPhase({ kind: "error", message: "The checker stopped unexpectedly. Try again, or try a different browser.", source })
        }
        w.postMessage({ files } satisfies WorkerRequest)
    }, [])

    const checkFiles = useCallback(
        (picked: File[]) => {
            // A workshop lookup still in flight must not replace this check
            abort.current?.abort()
            abort.current = null
            const files = picked.filter(f => f.name.toLowerCase().endsWith(".vpk"))
            if (files.length === 0) {
                setPhase({ kind: "error", message: "That isn't a .vpk file. Pick a .vpk, or a _dir.vpk with its numbered archives." })
                return
            }
            setLookup({ status: "idle" })
            const dir = files.find(f => /_dir\.vpk$/i.test(f.name)) ?? files[0]
            analyze(files, { kind: "files", names: files.map(f => f.name) }, dir?.name ?? "VPK")
        },
        [analyze]
    )

    const runWorkshopCheck = useCallback(async (details: WorkshopDetails) => {
        const controller = new AbortController()
        abort.current = controller
        const source: Source = { kind: "workshop", details }
        const label = details.title
        setLookup({ status: "idle" })
        setPhase({ kind: "working", label, step: "connect", done: 0, total: 1 })

        try {
            const response = await fetch(`/api/workshop/check?id=${details.id}`, { method: "POST", signal: controller.signal })
            if (response.status === 401) {
                setSteam({ status: "signed-out" })
                setPhase({ kind: "idle" })
                setLookup({ status: "needs-signin", details })
                return
            }
            if (!response.ok || !response.body) throw new Error(await readError(response, "Steam couldn't send this item's file list."))

            let manifestId: string | null = null
            for await (const message of readMessages(response.body)) {
                if (message.type === "error") throw new Error(message.message)
                if (message.type === "done") manifestId = message.manifestId
                else setPhase({ kind: "working", label, step: message.progress.phase, done: message.progress.done, total: message.progress.total })
            }
            const report = manifestId && (await fetchReport(details.id, manifestId, controller.signal))
            if (!report) throw new Error("The check stopped before it finished. Try again.")
            setPhase({ kind: "report", report, source })
        } catch (error) {
            if (controller.signal.aborted) return
            setPhase({ kind: "error", message: error instanceof Error ? error.message : "The check failed.", source })
        } finally {
            if (abort.current === controller) abort.current = null
        }
    }, [])

    const checkWorkshop = useCallback(
        async (input: string) => {
            abort.current?.abort()
            const controller = new AbortController()
            abort.current = controller
            setLookup({ status: "loading" })
            try {
                const response = await fetch(`/api/workshop/details?id=${encodeURIComponent(input.trim())}`, { signal: controller.signal })
                if (!response.ok) throw new Error(await readError(response, "Couldn't look up that workshop item."))
                const details = (await response.json()) as WorkshopDetails
                const report = details.checked ? await fetchReport(details.id, details.manifestId, controller.signal) : null
                if (report) {
                    setLookup({ status: "idle" })
                    setPhase({ kind: "report", report, source: { kind: "workshop", details } })
                } else if (steam.status === "signed-in") await runWorkshopCheck(details)
                else setLookup({ status: "needs-signin", details })
            } catch (error) {
                if (controller.signal.aborted) return
                setLookup({ status: "error", message: error instanceof Error ? error.message : "Couldn't look up that workshop item." })
            }
        },
        [steam.status, runWorkshopCheck]
    )

    const signedIn = useCallback(
        (accountName: string) => {
            setSteam({ status: "signed-in", accountName })
            if (lookup.status === "needs-signin") void runWorkshopCheck(lookup.details)
        },
        [lookup, runWorkshopCheck]
    )

    const signOut = useCallback(async () => {
        await fetch("/api/steam/session", { method: "DELETE" }).catch(() => undefined)
        setSteam({ status: "signed-out" })
    }, [])

    const reset = useCallback(() => {
        stop()
        setPhase({ kind: "idle" })
        setLookup({ status: "idle" })
    }, [stop])

    return { phase, steam, lookup, checkFiles, checkWorkshop, signedIn, signOut, reset, clearLookup: () => setLookup({ status: "idle" }) }
}

import { type DragEvent, type FormEvent, useId, useRef, useState } from "react"
import { formatBytes } from "./copy"
import { UploadIcon } from "./Icons"
import { SteamSignIn } from "./SteamSignIn"
import type { SteamState, WorkshopLookup } from "./useVpkCheck"

type IntakeProps = {
    steam: SteamState
    lookup: WorkshopLookup
    dragging: boolean
    onFiles: (files: File[]) => void
    onWorkshop: (input: string) => void
    onSignedIn: (accountName: string) => void
    onSignOut: () => void
    onClearLookup: () => void
}

/** Collects .vpk files from a drop, including ones inside a dropped folder (one level deep). */
export async function filesFromDrop(event: DragEvent | globalThis.DragEvent): Promise<File[]> {
    const transfer = event.dataTransfer
    if (!transfer) return []
    const entries = [...transfer.items].map(item => item.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
    if (entries.length === 0) return [...transfer.files]

    const files: File[] = []
    const readFile = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject))
    for (const entry of entries) {
        if (entry.isFile) files.push(await readFile(entry as FileSystemFileEntry))
        else if (entry.isDirectory) {
            const reader = (entry as FileSystemDirectoryEntry).createReader()
            const children: FileSystemEntry[] = []
            for (;;) {
                const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
                if (batch.length === 0) break
                children.push(...batch)
            }
            for (const child of children)
                if (child.isFile && child.name.toLowerCase().endsWith(".vpk")) files.push(await readFile(child as FileSystemFileEntry))
        }
    }
    return files
}

export function Intake({ steam, lookup, dragging, onFiles, onWorkshop, onSignedIn, onSignOut, onClearLookup }: IntakeProps) {
    const input = useRef<HTMLInputElement>(null)
    const [link, setLink] = useState("")
    const [signingIn, setSigningIn] = useState(false)
    const linkId = useId()
    const hintId = useId()

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (link.trim()) onWorkshop(link)
    }

    const needsSignIn = lookup.status === "needs-signin"

    return (
        <section className="intake" aria-label="Choose a VPK">
            <button type="button" className="dropzone" data-active={dragging || undefined} onClick={() => input.current?.click()} aria-describedby={hintId}>
                <UploadIcon className="dropzone-icon" />
                <span className="dropzone-title">Drop a .vpk here, or choose one</span>
                <span className="dropzone-hint" id={hintId}>
                    A single .vpk, or a <span className="mono">_dir.vpk</span> with its numbered archives. Folders work too.
                </span>
            </button>
            <input
                ref={input}
                type="file"
                accept=".vpk"
                multiple
                hidden
                onChange={event => {
                    const files = [...(event.target.files ?? [])]
                    event.target.value = ""
                    if (files.length) onFiles(files)
                }}
            />

            <p className="intake-privacy">Files you pick are read in your browser and never uploaded.</p>

            <div className="intake-divider" role="presentation">
                <span>or check a workshop map</span>
            </div>

            <form className="workshop-form" onSubmit={submit}>
                <label htmlFor={linkId} className="visually-hidden">
                    Workshop link or ID
                </label>
                <input
                    id={linkId}
                    className="field mono"
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Workshop link or ID"
                    value={link}
                    onChange={event => {
                        setLink(event.target.value)
                        if (lookup.status === "error" || needsSignIn) onClearLookup()
                    }}
                />
                <button type="submit" className="button" disabled={!link.trim() || lookup.status === "loading"}>
                    {lookup.status === "loading" ? "Looking up…" : "Check"}
                </button>
            </form>

            {lookup.status === "error" && (
                <p className="field-error" role="alert">
                    {lookup.message}
                </p>
            )}

            {needsSignIn && (
                <div className="workshop-item">
                    {lookup.details.previewUrl && <img className="workshop-preview" src={lookup.details.previewUrl} alt="" width={64} height={64} />}
                    <div className="workshop-meta">
                        <p className="workshop-title">{lookup.details.title}</p>
                        <p className="workshop-sub">
                            {formatBytes(lookup.details.size)} · Nobody has checked this version yet. Sign in with Steam to check it.
                        </p>
                        <p className="workshop-sub">
                            Already subscribed? Its files are in <span className="mono">steamapps/workshop/content/730/{lookup.details.id}</span>. Drop that
                            folder here instead.
                        </p>
                    </div>
                </div>
            )}

            <div className="steam-line" aria-live="polite">
                {steam.status === "signed-in" ? (
                    <p>
                        Signed in to Steam as <span className="steam-account">{steam.accountName}</span>
                        <span aria-hidden="true"> · </span>
                        <button type="button" className="text-button" onClick={onSignOut}>
                            Sign out
                        </button>
                    </p>
                ) : steam.status === "signed-out" && (signingIn || needsSignIn) ? (
                    <SteamSignIn
                        onDone={name => {
                            setSigningIn(false)
                            onSignedIn(name)
                        }}
                        onCancel={() => {
                            setSigningIn(false)
                            if (needsSignIn) onClearLookup()
                        }}
                    />
                ) : steam.status === "signed-out" ? (
                    <p>
                        Checking a new workshop map needs a Steam sign-in.{" "}
                        <button type="button" className="text-button" onClick={() => setSigningIn(true)}>
                            Sign in with Steam
                        </button>
                    </p>
                ) : null}
            </div>
        </section>
    )
}

import { useState } from "react"
import type { IssueGroup, IssueItem } from "../-lib/analyze"
import { formatBytes, formatCount, GROUP_COPY } from "./copy"
import { SeverityIcon } from "./Icons"

const PREVIEW = 6
const CONTEXT_PREVIEW = 2

/** A path with its folder quiet and its file name in full ink, so long lists scan by name. */
export function PathText({ path }: { path: string }) {
    const cut = path.lastIndexOf("/")
    if (cut < 0) return <span className="path">{path}</span>
    return (
        <span className="path">
            <span className="path-dir">{path.slice(0, cut + 1)}</span>
            {path.slice(cut + 1)}
        </span>
    )
}

function ItemRow({ item, contextLabel, isEvent }: { item: IssueItem; contextLabel?: string; isEvent: boolean }) {
    const [open, setOpen] = useState(false)
    const context = item.context ?? []
    const shown = open ? context : context.slice(0, CONTEXT_PREVIEW)

    return (
        <li className="issue-item">
            <div className="issue-item-main">
                {isEvent ? <span className="path">{item.subject}</span> : <PathText path={item.subject} />}
                {item.size !== undefined && <span className="issue-item-size">{formatBytes(item.size)}</span>}
            </div>
            {context.length > 0 && (
                <p className="issue-item-context">
                    {contextLabel ?? "In"}{" "}
                    {shown.map((c, i) => (
                        <span key={c}>
                            {i > 0 && ", "}
                            <PathText path={c} />
                        </span>
                    ))}
                    {context.length > CONTEXT_PREVIEW && (
                        <>
                            {" "}
                            <button type="button" className="text-button" onClick={() => setOpen(o => !o)}>
                                {open ? "less" : `and ${formatCount(context.length - CONTEXT_PREVIEW)} more`}
                            </button>
                        </>
                    )}
                </p>
            )}
        </li>
    )
}

export function IssueGroupCard({ group }: { group: IssueGroup }) {
    const [expanded, setExpanded] = useState(false)
    const copy = GROUP_COPY[group.kind]
    const items = expanded ? group.items : group.items.slice(0, PREVIEW)
    const headingId = `group-${group.kind}`

    return (
        <article className="issue-group" data-severity={group.severity} aria-labelledby={headingId}>
            <header className="issue-group-head">
                <SeverityIcon severity={group.severity} className="issue-group-icon" />
                <h3 id={headingId} className="issue-group-title">
                    {copy.title}
                </h3>
                <span className="issue-group-count">{formatCount(group.items.length)}</span>
                {group.size !== undefined && <span className="issue-group-size">{formatBytes(group.size)}</span>}
            </header>
            <p className="issue-group-summary">{typeof copy.summary === "string" ? copy.summary : copy.summary(group.items[0]?.subject ?? "")}</p>
            <p className="issue-group-fix">
                {copy.fix}
                {group.kind === "music-volume" && <code className="snippet">use_mode_music_volume = false</code>}
            </p>
            <ul className="issue-items">
                {items.map(item => (
                    <ItemRow key={item.subject} item={item} contextLabel={copy.itemContext} isEvent={group.kind === "music-volume"} />
                ))}
            </ul>
            {group.items.length > PREVIEW && (
                <button type="button" className="show-more" aria-expanded={expanded} onClick={() => setExpanded(e => !e)}>
                    {expanded ? "Show fewer" : `Show all ${formatCount(group.items.length)}`}
                </button>
            )}
        </article>
    )
}

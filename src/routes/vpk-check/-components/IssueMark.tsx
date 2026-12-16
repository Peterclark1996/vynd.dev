import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import type { TreeIssue } from "../-lib/analyze"
import { formatCount, tipCopy } from "./copy"
import { ErrorIcon, WarningIcon } from "./Icons"

const SUBJECTS = 3
const GAP = 4
const MARGIN = 8
const OPEN_DELAY = 80
/** Long enough to cross the gap from the mark into the tooltip */
const CLOSE_DELAY = 120

const Glyph = ({ severity }: { severity: TreeIssue["severity"] }) => (severity === "error" ? <ErrorIcon /> : <WarningIcon />)

/** The error or warning glyph on a file tree row, with a tooltip saying what is wrong. */
export function IssueMark({ issues, isFolder }: { issues: TreeIssue[]; isFolder: boolean }) {
    const [open, setOpen] = useState(false)
    const root = useRef<HTMLSpanElement>(null)
    const tip = useRef<HTMLSpanElement>(null)
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
    const id = useId()

    const severity = issues.some(i => i.severity === "error") ? "error" : "warning"
    const entries = issues.map(issue => ({ issue, ...tipCopy(issue, isFolder) }))

    const set = (next: boolean, delay = 0) => {
        clearTimeout(timer.current)
        if (delay) timer.current = setTimeout(() => setOpen(next), delay)
        else setOpen(next)
    }

    useEffect(() => () => clearTimeout(timer.current), [])

    useLayoutEffect(() => {
        const mark = root.current
        const el = tip.current
        if (!open || !mark || !el) return

        // The top layer keeps the tooltip clear of every clipped or animated ancestor
        el.showPopover()
        const place = () => {
            const anchor = mark.getBoundingClientRect()
            const above = anchor.top - GAP - el.offsetHeight
            const left = anchor.left + anchor.width / 2 - el.offsetWidth / 2
            el.style.top = `${above >= MARGIN ? above : anchor.bottom + GAP}px`
            el.style.left = `${Math.max(MARGIN, Math.min(left, document.documentElement.clientWidth - el.offsetWidth - MARGIN))}px`
        }
        place()

        const onKeyDown = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
        const onPointerDown = (e: PointerEvent) => !mark.contains(e.target as Node) && setOpen(false)
        window.addEventListener("scroll", place, { capture: true, passive: true })
        window.addEventListener("resize", place)
        document.addEventListener("keydown", onKeyDown)
        document.addEventListener("pointerdown", onPointerDown)
        return () => {
            window.removeEventListener("scroll", place, { capture: true })
            window.removeEventListener("resize", place)
            document.removeEventListener("keydown", onKeyDown)
            document.removeEventListener("pointerdown", onPointerDown)
        }
    }, [open])

    return (
        // Clicks stay here, so tapping a folder's mark explains it without opening the folder
        <span
            ref={root}
            role="presentation"
            className="issue-mark"
            onClick={e => e.stopPropagation()}
            onPointerEnter={e => e.pointerType === "mouse" && set(true, OPEN_DELAY)}
            onPointerLeave={e => e.pointerType === "mouse" && set(false, CLOSE_DELAY)}
        >
            <button
                type="button"
                className="issue-mark-button"
                data-severity={severity}
                aria-label={`${severity === "error" ? "Error" : "Warning"}: ${entries.map(e => e.title).join(", ")}`}
                aria-describedby={open ? id : undefined}
                onClick={() => set(true)}
                onFocus={() => set(true)}
                onBlur={() => set(false)}
            >
                <Glyph severity={severity} />
            </button>
            {open && (
                <span ref={tip} id={id} role="tooltip" popover="manual" className="issue-tip">
                    {entries.map(({ issue, title, text }) => (
                        <span key={issue.kind} className="issue-tip-item">
                            <span data-severity={issue.severity}>
                                <Glyph severity={issue.severity} />
                            </span>
                            <span>
                                <span className="issue-tip-title">{title}</span>
                                <span className="issue-tip-text">{text}</span>
                                {issue.subjects?.slice(0, SUBJECTS).map(s => (
                                    <span key={s} className="issue-tip-subject">
                                        {s}
                                    </span>
                                ))}
                                {issue.subjects && issue.subjects.length > SUBJECTS && (
                                    <span className="issue-tip-more">and {formatCount(issue.subjects.length - SUBJECTS)} more</span>
                                )}
                            </span>
                        </span>
                    ))}
                </span>
            )}
        </span>
    )
}

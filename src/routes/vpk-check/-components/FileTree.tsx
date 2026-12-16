import { useMemo, useState } from "react"
import type { TreeNode } from "../-lib/analyze"
import { formatBytes, formatCount, percent, plural } from "./copy"
import { ArchiveIcon, ChevronIcon } from "./Icons"
import { IssueMark } from "./IssueMark"

const PAGE = 150

type Row = TreeNode & { label: string; key: string }

/** Folds single-folder chains (maps/ → de_x/ → lightmaps/) into one row, like a compact explorer. */
function compact(node: TreeNode, key: string): Row {
    let label = node.name
    let current = node
    while (current.children?.length === 1 && current.children[0]?.children && !current.archive && !current.children[0].archive) {
        current = current.children[0]
        label += `/${current.name}`
    }
    return { ...current, label, key }
}

function TreeRows({ node, parentKey, depth, rootSize }: { node: TreeNode; parentKey: string; depth: number; rootSize: number }) {
    const [limit, setLimit] = useState(PAGE)
    const rows = useMemo(() => (node.children ?? []).map(child => compact(child, `${parentKey}/${child.name}`)), [node, parentKey])
    const visible = rows.slice(0, limit)

    return (
        <>
            {visible.map(row => (
                <TreeRow key={row.key} row={row} depth={depth} rootSize={rootSize} />
            ))}
            {rows.length > limit && (
                <li className="tree-row tree-more" style={{ "--depth": depth } as React.CSSProperties}>
                    <button type="button" className="text-button" onClick={() => setLimit(l => l + PAGE)}>
                        Show {formatCount(Math.min(PAGE, rows.length - limit))} more of {formatCount(rows.length - limit)}
                    </button>
                </li>
            )}
        </>
    )
}

function TreeRow({ row, depth, rootSize }: { row: Row; depth: number; rootSize: number }) {
    const [open, setOpen] = useState(false)
    const isFolder = !!row.children
    const style = { "--depth": depth } as React.CSSProperties
    const share = rootSize > 0 ? row.size / rootSize : 0

    const label = (
        <span className="tree-label" title={row.label}>
            {row.label}
            {isFolder && <span className="tree-slash">/</span>}
        </span>
    )

    const content = (
        <>
            <span className="tree-name">
                {isFolder ? (
                    // No handler of its own: its click, from mouse or keyboard, bubbles to the row
                    <button
                        type="button"
                        className="tree-toggle"
                        aria-expanded={open}
                        aria-label={`${row.label}, ${formatBytes(row.size)}, ${plural(row.files, "file")}`}
                    >
                        <ChevronIcon className="tree-chevron" />
                        {row.archive && <ArchiveIcon className="tree-archive" label="Map archive" />}
                        {label}
                    </button>
                ) : (
                    <>
                        <span className="tree-chevron-space" aria-hidden="true" />
                        {label}
                    </>
                )}
                {row.issues && <IssueMark issues={row.issues} isFolder={isFolder} />}
            </span>
            <span className="tree-bar" aria-hidden="true">
                <span className="tree-bar-fill" style={{ width: `${Math.max(share * 100, row.size > 0 ? 1 : 0)}%` }} />
            </span>
            <span className="tree-size">{formatBytes(row.size)}</span>
            <span className="tree-share">{percent(row.size, rootSize)}</span>
        </>
    )

    return (
        <li className="tree-item">
            {isFolder ? (
                <div role="presentation" className="tree-row tree-folder" style={style} onClick={() => setOpen(o => !o)}>
                    {content}
                </div>
            ) : (
                <div className="tree-row" style={style}>
                    {content}
                </div>
            )}
            {isFolder && open && (
                <ul className="tree-list">
                    <TreeRows node={row} parentKey={row.key} depth={depth + 1} rootSize={rootSize} />
                </ul>
            )}
        </li>
    )
}

export function FileTree({ tree }: { tree: TreeNode }) {
    return (
        <section className="report-section" aria-labelledby="files-heading">
            <div className="section-head">
                <h2 id="files-heading" className="section-title">
                    Files
                </h2>
                <p className="section-meta">
                    {plural(tree.files, "file")} · {formatBytes(tree.size)}
                </p>
            </div>
            <p className="section-note">Largest first. Bars and percentages are each item's share of the whole VPK. Map archives open like folders.</p>
            <div className="tree-head" aria-hidden="true">
                <span>Name</span>
                <span />
                <span>Size</span>
                <span>Share</span>
            </div>
            <ul className="tree-list tree-root">
                <TreeRows node={tree} parentKey="" depth={0} rootSize={tree.size} />
            </ul>
        </section>
    )
}

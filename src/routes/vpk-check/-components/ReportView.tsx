import type { Report } from "../-lib/analyze"
import { formatBytes, formatCount, NOTICE_COPY, plural } from "./copy"
import { FileTree } from "./FileTree"
import { CheckIcon, ErrorIcon, WarningIcon } from "./Icons"
import { IssueGroupCard } from "./Issues"
import { SizeSummary } from "./Sizes"
import type { Source } from "./useVpkCheck"

function verdict(report: Report): string {
    const crash = report.groups.some(g => g.kind === "missing-model" || g.kind === "missing-material")
    if (crash) return "This map can crash when it loads."
    if (report.errorCount > 0) return "This VPK has problems to fix before it ships."
    if (report.warningCount > 0) return "Nothing here should break the map."
    return "All clear."
}

export function ReportView({ report, source, onReset }: { report: Report; source: Source; onReset: () => void }) {
    const errors = report.groups.filter(g => g.severity === "error")
    const warnings = report.groups.filter(g => g.severity === "warning")
    const notices = report.notices.filter(n => !(n === "unused-skipped" && report.notices.includes("no-map")))
    const reclaimable = warnings.reduce((s, g) => s + (g.size ?? 0), 0)

    return (
        <div className="report">
            <header className="report-head">
                <div className="report-id">
                    <p className="report-name">{source.kind === "workshop" ? source.details.title : <span className="mono">{report.name}</span>}</p>
                    <p className="report-meta">
                        {source.kind === "workshop" && (
                            <>
                                Workshop <span className="mono">{source.details.id}</span> ·{" "}
                            </>
                        )}
                        {formatBytes(report.diskSize)} · {plural(report.fileCount, "file")}
                    </p>
                </div>
                <button type="button" className="button" onClick={onReset}>
                    Check another
                </button>
            </header>

            <section className="verdict" aria-labelledby="verdict-heading">
                <h2 id="verdict-heading" className="verdict-line">
                    {verdict(report)}
                </h2>
                <div className="verdict-counts">
                    {report.errorCount > 0 ? (
                        <a className="count-pill" data-severity="error" href="#errors">
                            <ErrorIcon />
                            {plural(report.errorCount, "error")}
                        </a>
                    ) : (
                        <span className="count-pill">
                            <CheckIcon />
                            No errors
                        </span>
                    )}
                    {report.warningCount > 0 ? (
                        <a className="count-pill" data-severity="warning" href="#warnings">
                            <WarningIcon />
                            {plural(report.warningCount, "warning")}
                        </a>
                    ) : (
                        <span className="count-pill">
                            <CheckIcon />
                            No warnings
                        </span>
                    )}
                    {reclaimable > 0 && <span className="verdict-note">{formatBytes(reclaimable)} could be cut from the download</span>}
                </div>
                {notices.length > 0 && (
                    <ul className="notices">
                        {notices.map(n => (
                            <li key={n}>{NOTICE_COPY[n]}</li>
                        ))}
                    </ul>
                )}
            </section>

            {errors.length > 0 && (
                <section className="report-section" id="errors" aria-labelledby="errors-heading">
                    <div className="section-head">
                        <h2 id="errors-heading" className="section-title">
                            Errors
                        </h2>
                        <p className="section-meta">{formatCount(report.errorCount)}</p>
                    </div>
                    <div className="issue-groups">
                        {errors.map(g => (
                            <IssueGroupCard key={g.kind} group={g} />
                        ))}
                    </div>
                </section>
            )}

            {warnings.length > 0 && (
                <section className="report-section" id="warnings" aria-labelledby="warnings-heading">
                    <div className="section-head">
                        <h2 id="warnings-heading" className="section-title">
                            Warnings
                        </h2>
                        <p className="section-meta">{formatCount(report.warningCount)}</p>
                    </div>
                    <div className="issue-groups">
                        {warnings.map(g => (
                            <IssueGroupCard key={g.kind} group={g} />
                        ))}
                    </div>
                </section>
            )}

            <SizeSummary report={report} />
            <FileTree tree={report.tree} />

            {report.baseAssets && (
                <p className="report-foot">
                    Missing models and materials were checked against {report.baseAssets.label || "CS2"} ({formatCount(report.baseAssets.count)} models and
                    materials).
                </p>
            )}
        </div>
    )
}

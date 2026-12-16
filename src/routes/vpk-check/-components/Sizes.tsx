import type { CategoryTotal, Report } from "../-lib/analyze"
import { ALWAYS_SHOWN, CATEGORY_HINTS, CATEGORY_LABELS, formatBytes, percent, plural } from "./copy"

export function SizeSummary({ report }: { report: Report }) {
    const total = report.categories.reduce((s, c) => s + c.size, 0)
    const rows: CategoryTotal[] = [...report.categories.filter(c => c.size > 0)]
    for (const key of ALWAYS_SHOWN) if (!rows.some(r => r.key === key)) rows.push({ key, size: 0, count: 0 })
    const largest = Math.max(1, ...rows.map(r => r.size))

    return (
        <section className="report-section" aria-labelledby="sizes-heading">
            <div className="section-head">
                <h2 id="sizes-heading" className="section-title">
                    Where the size goes
                </h2>
                <p className="section-meta">{formatBytes(total)} of files</p>
            </div>

            <ul className="bars">
                {rows.map(row => (
                    <li key={row.key} className="bar-row" data-empty={row.size === 0 || undefined}>
                        <span className="bar-label">
                            <span className="bar-name">{CATEGORY_LABELS[row.key]}</span>
                            <span className="bar-hint">
                                {row.count > 0 ? `${plural(row.count, "file")} · ${CATEGORY_HINTS[row.key]}` : `None · ${CATEGORY_HINTS[row.key]}`}
                            </span>
                        </span>
                        <span className="bar-track" aria-hidden="true">
                            <span className="bar-fill" style={{ width: `${(row.size / largest) * 100}%` }} />
                        </span>
                        <span className="bar-value">{row.size > 0 ? formatBytes(row.size) : "—"}</span>
                        <span className="bar-share">{percent(row.size, total)}</span>
                    </li>
                ))}
            </ul>

            {report.maps.length > 0 && (
                <div className="maps">
                    <h3 className="subsection-title">{report.maps.length === 1 ? "Map" : "Maps"}</h3>
                    <div className="table-scroll">
                        <table className="maps-table">
                            <thead>
                                <tr>
                                    <th scope="col">Name</th>
                                    <th scope="col">Size</th>
                                    <th scope="col">Lighting</th>
                                    <th scope="col">Nav mesh</th>
                                    <th scope="col">Geometry</th>
                                </tr>
                            </thead>
                            <tbody>
                                {report.maps.map(map => (
                                    <tr key={map.name}>
                                        <th scope="row" className="mono">
                                            {map.name}
                                        </th>
                                        <td>{formatBytes(map.size)}</td>
                                        <td>{map.lighting ? formatBytes(map.lighting) : "—"}</td>
                                        <td>{map.nav > 1024 ? formatBytes(map.nav) : map.nav ? "Empty" : "None"}</td>
                                        <td>{map.geometry ? formatBytes(map.geometry) : "—"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </section>
    )
}

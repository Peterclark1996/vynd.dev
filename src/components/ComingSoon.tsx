import type { Project } from "~/projects"
import { BackLink } from "./BackLink"

/** Placeholder page for a project that is listed but not built yet. Mirrors the home page's centred stage. */
export function ComingSoon({ project }: { project: Project }) {
    return (
        <main className="stage">
            <nav className="stage-nav" aria-label="Site">
                <BackLink />
            </nav>

            <h1 className="stage-title">{project.name}</h1>

            <div className="stage-body">
                <p className="stage-lede">{project.description}</p>
                <p className="stage-status">
                    <span className="stage-dot" aria-hidden="true" />
                    Not built yet
                </p>
            </div>
        </main>
    )
}

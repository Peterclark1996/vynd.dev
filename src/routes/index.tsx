import { createFileRoute, Link } from "@tanstack/react-router"
import { Arrow } from "~/components/Arrow"
import { projects } from "~/projects"

export const Route = createFileRoute("/")({
    component: Home
})

function Home() {
    return (
        <main className="home">
            <h1 className="wordmark">vynd</h1>

            <nav aria-label="Projects">
                <ul className="projects">
                    {projects.map(project => (
                        <li key={project.slug}>
                            <Link to={`/${project.slug}` as const} className="project-link">
                                <span className="project-name">{project.name}</span>
                                <span className="project-path">/{project.slug}</span>
                                <Arrow className="project-arrow" />
                            </Link>
                        </li>
                    ))}
                </ul>
            </nav>
        </main>
    )
}

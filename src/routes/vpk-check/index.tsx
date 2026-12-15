import { createFileRoute } from "@tanstack/react-router"
import { ComingSoon } from "~/components/ComingSoon"
import { getProject } from "~/projects"

const project = getProject("vpk-check")

export const Route = createFileRoute("/vpk-check/")({
    head: () => ({
        meta: [{ title: `${project.name} · vynd` }, { name: "description", content: project.description }]
    }),
    component: () => <ComingSoon project={project} />
})

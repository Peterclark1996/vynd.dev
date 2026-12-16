/**
 * Registry of every project hosted on vynd.dev.
 *
 * Each project lives in its own route folder at `src/routes/<slug>/`.
 * Files/folders inside a route folder prefixed with `-` (e.g. `-components/`)
 * are ignored by the router, so project-specific code can live alongside its route.
 */
export type Project = {
    slug: string
    name: string
    description: string
}

export const projects = [
    {
        slug: "vpk-check",
        name: "vpk check",
        description: "Check a CS2 map's VPK for missing assets, wasted space and broken soundevents."
    }
] as const satisfies readonly Project[]

export type ProjectSlug = (typeof projects)[number]["slug"]

export const getProject = (slug: ProjectSlug) => {
    const project = projects.find(p => p.slug === slug)
    if (!project) throw new Error(`Unknown project: ${slug}`)
    return project
}

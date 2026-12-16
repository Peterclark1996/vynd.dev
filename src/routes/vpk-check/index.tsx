import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { BackLink } from "~/components/BackLink"
import { getProject } from "~/projects"
import { filesFromDrop, Intake } from "./-components/Intake"
import { ReportView } from "./-components/ReportView"
import { useVpkCheck } from "./-components/useVpkCheck"
import pageCss from "./-components/vpk-check.css?url"
import { Working } from "./-components/Working"

const project = getProject("vpk-check")

export const Route = createFileRoute("/vpk-check/")({
    head: () => ({
        meta: [{ title: `${project.name} · vynd` }, { name: "description", content: project.description }],
        links: [{ rel: "stylesheet", href: pageCss }]
    }),
    component: VpkCheck
})

function VpkCheck() {
    const check = useVpkCheck()
    const { phase } = check
    const [dragging, setDragging] = useState(false)
    const accepting = phase.kind === "idle" || phase.kind === "error"

    // The whole page is a drop target while it is waiting for a file
    useEffect(() => {
        if (!accepting) return
        let depth = 0
        const enter = (e: DragEvent) => {
            if (!e.dataTransfer?.types.includes("Files")) return
            e.preventDefault()
            depth++
            setDragging(true)
        }
        const over = (e: DragEvent) => {
            if (e.dataTransfer?.types.includes("Files")) e.preventDefault()
        }
        const leave = () => {
            depth = Math.max(0, depth - 1)
            if (depth === 0) setDragging(false)
        }
        const drop = async (e: DragEvent) => {
            if (!e.dataTransfer?.types.includes("Files")) return
            e.preventDefault()
            depth = 0
            setDragging(false)
            const files = await filesFromDrop(e)
            if (files.length) check.checkFiles(files)
        }
        window.addEventListener("dragenter", enter)
        window.addEventListener("dragover", over)
        window.addEventListener("dragleave", leave)
        window.addEventListener("drop", drop)
        return () => {
            window.removeEventListener("dragenter", enter)
            window.removeEventListener("dragover", over)
            window.removeEventListener("dragleave", leave)
            window.removeEventListener("drop", drop)
        }
    }, [accepting, check.checkFiles])

    return (
        <main className="vpk" data-phase={phase.kind}>
            <nav className="stage-nav" aria-label="Site">
                <BackLink />
            </nav>

            <header className="vpk-head">
                <h1 className="stage-title vpk-title">{project.name}</h1>
                {phase.kind === "idle" && <p className="stage-lede vpk-lede">{project.description}</p>}
            </header>

            <div className="vpk-body">
                {phase.kind === "working" && <Working phase={phase} onCancel={check.reset} />}

                {phase.kind === "report" && <ReportView report={phase.report} source={phase.source} onReset={check.reset} />}

                {phase.kind === "error" && (
                    <div className="failure" role="alert">
                        <p className="failure-title">Couldn't check this VPK</p>
                        <p className="failure-message">{phase.message}</p>
                    </div>
                )}

                {accepting && (
                    <Intake
                        steam={check.steam}
                        lookup={check.lookup}
                        dragging={dragging}
                        onFiles={check.checkFiles}
                        onWorkshop={check.checkWorkshop}
                        onSignedIn={check.signedIn}
                        onSignOut={check.signOut}
                        onClearLookup={check.clearLookup}
                    />
                )}
            </div>
        </main>
    )
}

import { formatCount } from "./copy"
import type { Phase } from "./useVpkCheck"

type WorkingPhase = Extract<Phase, { kind: "working" }>

function stepText(phase: WorkingPhase) {
    switch (phase.step) {
        case "connect":
            return "Connecting to Steam…"
        case "open":
            return "Opening the VPK…"
        case "scan":
            return `Reading files · ${formatCount(phase.done)} of ${formatCount(phase.total)}`
        case "check":
            return "Checking references…"
    }
}

function fraction(phase: WorkingPhase) {
    const part = phase.total > 0 ? Math.min(1, phase.done / phase.total) : 0
    if (phase.step === "connect") return 0.01
    if (phase.step === "open") return 0.02
    if (phase.step === "scan") return 0.05 + part * 0.9
    return 0.97
}

export function Working({ phase, onCancel }: { phase: WorkingPhase; onCancel: () => void }) {
    const value = fraction(phase)
    return (
        <section className="working" aria-live="polite" aria-busy="true">
            <p className="working-label">{phase.label}</p>
            <p className="working-step">{stepText(phase)}</p>
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label="Progress">
                <div className="progress-fill" style={{ transform: `scaleX(${value})` }} />
            </div>
            <button type="button" className="text-button" onClick={onCancel}>
                Cancel
            </button>
        </section>
    )
}

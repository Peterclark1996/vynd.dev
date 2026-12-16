import type { ReactNode } from "react"

type IconProps = { className?: string; label?: string }

function Icon({ className, label, children }: IconProps & { children: ReactNode }) {
    return (
        <svg
            className={className}
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            role={label ? "img" : undefined}
            aria-label={label}
            aria-hidden={label ? undefined : true}
        >
            {children}
        </svg>
    )
}

/** Octagon: the shape of a stop sign, so errors read without colour. */
export const ErrorIcon = (props: IconProps) => (
    <Icon {...props}>
        <path d="M5.5 1.75h5l3.75 3.75v5l-3.75 3.75h-5L1.75 10.5v-5z" />
        <path d="M8 5v3.5M8 11h.01" />
    </Icon>
)

/** Triangle: a caution sign, so warnings read without colour. */
export const WarningIcon = (props: IconProps) => (
    <Icon {...props}>
        <path d="M8 1.9 14.6 13.6H1.4z" />
        <path d="M8 6.25v3M8 11.6h.01" />
    </Icon>
)

export const CheckIcon = (props: IconProps) => (
    <Icon {...props}>
        <circle cx="8" cy="8" r="6.25" />
        <path d="M5.5 8.25 7.25 10l3.25-3.75" />
    </Icon>
)

export const ChevronIcon = (props: IconProps) => (
    <Icon {...props}>
        <path d="M6 4l4 4-4 4" />
    </Icon>
)

export const UploadIcon = (props: IconProps) => (
    <Icon {...props}>
        <path d="M8 10.5V2.5M4.75 5.75 8 2.5l3.25 3.25M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" />
    </Icon>
)

export const ArchiveIcon = (props: IconProps) => (
    <Icon {...props}>
        <path d="M2.5 4.5h11v8a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1zM1.75 2.5h12.5v2H1.75zM6.5 7.5h3" />
    </Icon>
)

export const SeverityIcon = ({ severity, className }: { severity: "error" | "warning"; className?: string }) =>
    severity === "error" ? <ErrorIcon className={className} label="Error" /> : <WarningIcon className={className} label="Warning" />

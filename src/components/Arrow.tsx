type ArrowProps = { direction?: "right" | "left"; className?: string }

export function Arrow({ direction = "right", className }: ArrowProps) {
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
            aria-hidden="true"
        >
            <path d={direction === "left" ? "M13 8H3M7 4L3 8l4 4" : "M3 8h10M9 4l4 4-4 4"} />
        </svg>
    )
}

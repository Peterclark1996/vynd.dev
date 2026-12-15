import { Link } from "@tanstack/react-router"
import { Arrow } from "./Arrow"

export function BackLink() {
    return (
        <Link to="/" className="back">
            <Arrow direction="left" className="back-arrow" />
            vynd
        </Link>
    )
}

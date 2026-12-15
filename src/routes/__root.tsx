/// <reference types="vite/client" />

import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { BackLink } from "~/components/BackLink"
import appCss from "~/styles/app.css?url"

export const Route = createRootRoute({
    head: () => ({
        meta: [
            { charSet: "utf-8" },
            { name: "viewport", content: "width=device-width, initial-scale=1" },
            { title: "vynd" },
            { name: "description", content: "vynd" },
            { name: "theme-color", content: "#08080a" }
        ],
        links: [
            { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
            { rel: "preload", href: "/fonts/schibsted-grotesk-latin.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
            { rel: "stylesheet", href: appCss }
        ]
    }),
    component: RootComponent,
    notFoundComponent: NotFound
})

function RootComponent() {
    return (
        <RootDocument>
            <Outlet />
        </RootDocument>
    )
}

function RootDocument({ children }: { children: ReactNode }) {
    return (
        <html lang="en">
            <head>
                <HeadContent />
            </head>
            <body>
                {children}
                <Scripts />
            </body>
        </html>
    )
}

function NotFound() {
    return (
        <main className="stage">
            <nav className="stage-nav" aria-label="Site">
                <BackLink />
            </nav>
            <h1 className="stage-title">Not found</h1>
            <div className="stage-body">
                <p className="stage-lede">Nothing lives at this address.</p>
            </div>
        </main>
    )
}

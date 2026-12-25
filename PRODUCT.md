# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The general public: anyone who arrives at vynd.dev from a search result or a shared link, usually looking for a specific tool, and sometimes browsing to see what else is here.

## Product Purpose

vynd.dev is a personal portfolio that also hosts the author's web-based tools. Each tool lives at its own path (e.g. `/vpk-check`) and is linked from the home page. Success: a visitor recognises the site as one coherent place and gets to the tool they want straight away.

## Positioning

A single maker's workshop of small, focused tools, rather than a SaaS product or a CV site.

## Operating Context

Visitors arrive in a browser on desktop or mobile, often in the middle of a task (modding a game, debugging a file) and wanting a quick answer.

## Capabilities and Constraints

- Projects so far are game/modding tools (Source / Valve formats, e.g. VPK archives) and general developer tools.
- First project: "vpk check": checks a CS2 addon VPK (picked from disk, or a workshop link with Steam sign-in) for missing models and materials, unused files, uncompiled sources and misconfigured music soundevents, and breaks down its size. Picked files stay in the browser; workshop maps are checked on the server, and each version's report is kept in memory for everyone.
- Stack: TanStack Start with React and TypeScript, rendered on the server. The project registry is `src/projects.ts`, and each project has its own route folder.
- Hosting: vynd.dev, on one Fly.io machine in London behind Cloudflare. See `DEPLOY.md`.

## Brand Commitments

- The name is "vynd", always lowercase.
- The home page shows the name and the project links, and nothing else for now. The name leads and the projects are secondary.

## Evidence on Hand

No screenshots, testimonials, usage numbers or write-ups exist yet. Do not invent any.

## Product Principles

- Get people to the tool fast; the home page is a doorway, not a destination.
- Quiet over busy: little competing motion or decoration.
- One coherent home for many small, unrelated tools.

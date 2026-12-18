# OrbitOps — Project Overview

## Vision
OrbitOps is an AI-powered business procurement and payment automation platform built on Stellar for **Stellar Hacks: Full Orbit 2026**. It enables businesses to manage approved vendors, ingest PDF/image invoices with AI-assisted extraction, detect duplicate invoices deterministically, enforce spending policies, route payments through human approval workflows, and execute verifiable USDC payments on Stellar Testnet via non-custodial user wallet signing.

## Security Thesis
**AI must NEVER independently authorize or sign a payment.**
> AI recommends. Backend validates. Human authorizes. Wallet signs. Stellar settles.

## Target Scope (Backend)
- **Location:** `backend/` inside `c:\projects and hackathons\orbitops`
- **Stack:** Node.js 24, TypeScript (strict), Express.js, PostgreSQL 18, Prisma ORM, Zod, Argon2, JWT, `@stellar/stellar-sdk`, Vitest, Supertest, OpenAPI/Swagger, ESLint, Prettier, pnpm.
- **Methodology:** Incremental milestone-driven delivery (Milestones 1–8) adapted to GSD planning artifacts in `.planning/`.

## Current Repository State
- Workspace initialized as a clean repository (`backend/` to be created in Milestone 1).
- GSD skills installed in user config; `.planning/` artifacts established here as the single source of truth.
- PostgreSQL 18 detected locally on port `5432`.
- Stellar Testnet configuration verified against official Stellar documentation (`developers.stellar.org`).

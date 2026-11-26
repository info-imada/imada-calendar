# Shell and Shared Primitives Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish one responsive, accessible shell and one compatible product-component vocabulary for every later Calendar IMADA redesign phase.

**Architecture:** Keep `AppShell` as the only authenticated shell and evolve `src/components/product/` in place. Add a structural `ViewportMode` contract without deleting the existing compact interaction behavior until consumers migrate. Use the existing ShadCN/Base UI primitives and Tailwind tokens; do not create a parallel design system.

**Tech Stack:** Next.js App Router, React, TypeScript, Tailwind CSS, ShadCN/Base UI, Vitest, Testing Library and browser QA.

**Spec:** `docs/superpowers/specs/2026-09-30-calendar-imada-complete-redesign-design.md`

## Global Constraints

- Preserve Server Components for data loading and Client Components for interaction.
- Preserve RBAC, scopes, route visibility, notification ownership and sign-out behavior.
- Preserve current `PageHeader`, `OperationalToolbar`, `FilterBar`, `ResponsiveSheet`, `FormActions`, `ResponsiveDataView`, states, badges and `UserAvatar` consumers.
- Keep `work_logs`, `work_log_attachments`, `calendar_notifications`, email, PDF, export, R2 and outbox contracts unchanged.
- Preserve Fase 1B MariaDB pool configuration and do not redesign around the infrastructure limit.
- Treat `<768` as mobile, `768–1151` as tablet rail and `>=1152` as desktop sidebar.
- No Prisma, schema, API, Server Action, `src/lib` business rule or `/e2e-action-probe` change.
- No production data, commit, push or deploy.

## Review Focus

1. Navigation permission filtering must remain identical when the shell changes mode; pin with `AppShell` tests in Task 1.
2. A 1023→1024 resize must not switch rail/sidebar abruptly; pin with viewport contract tests and browser QA in Task 1.
3. Bottom navigation and sticky actions must both respect safe area; pin with shell/form contract tests in Tasks 1 and 4.
4. A keyboard focus must return to the trigger after closing Drawer/Sheet; pin with responsive-surface tests in Task 4.
5. Existing consumers using `useIsMobile()` must not break while `ViewportMode` is introduced; pin with hook compatibility tests in Task 1.

## Interfaces

This phase produces the contracts later phases consume:

```ts
type ViewportMode = "mobile" | "tablet" | "desktop";
function useViewportMode(): ViewportMode;
```

`useIsMobile()` remains exported during migration and retains its current compact interaction semantics until all consumers explicitly use `ViewportMode`.

`ResponsiveToolbar`, `FilterBar`, `MobileFilterSheet`, `ResponsiveSheet`, `StickyFormActions`, `ResponsiveDataView`, `EmptyState`, `ErrorState`, `LoadingState`, `StatusBadge`, `PriorityBadge`, `DetailHeader`, `MetadataRow` and `MobileActionBar` are the shared contracts for Phases B–E.

## Tasks

### Task A1: Introduce structural viewport modes and smooth the AppShell

**Files:**

- Create: none.
- Modify: `src/hooks/use-mobile.ts`, `src/hooks/use-mobile.test.ts`, `src/components/layout/app-shell.tsx`, `src/components/layout/app-shell.test.tsx`, `src/app/globals.css`.
- Test: `src/hooks/use-mobile.test.ts`, `src/components/layout/app-shell.test.tsx`.

**Interfaces:**

- Consumes: current `primaryItems`, `isCurrentRoute`, `NotificationInboxData`, `ThemeToggle`, sign-out and permission props.
- Produces: `ViewportMode`, `useViewportMode()`, stable mobile/tablet/desktop shell behavior and unchanged navigation permission contract.

- [ ] **Step 1: Write failing tests** for `useViewportMode()` at 767/768/1023/1024/1151/1152, `useIsMobile()` compatibility, `aria-current`, hidden unauthorized items, and bottom-nav presence only in mobile mode.
- [ ] **Step 2: Run the focused tests and confirm they fail** because the structural hook and 1152 shell mode do not yet exist.
- [ ] **Step 3: Implement the minimum viewport contract** in `src/hooks/use-mobile.ts`: keep `useIsMobile()` compatible, add the structural mode snapshot, and avoid importing browser APIs from Server Components.
- [ ] **Step 4: Evolve `AppShell`** so `<768` uses bottom navigation, `768–1151` uses a labeled compact rail, and `>=1152` uses the full sidebar. Keep the same item list, permission filtering, `aria-current`, notification trigger, theme and sign-out.
- [ ] **Step 5: Add CSS breakpoints and safe-area rules** using existing Tailwind/global tokens; avoid changing the `lg` meaning globally or introducing an unrelated Tailwind config migration.
- [ ] **Step 6: Run tests**: `pnpm exec vitest run src/hooks/use-mobile.test.ts src/components/layout/app-shell.test.tsx` and expect PASS.
- [ ] **Step 7: Browser QA** at 320×568, 768×1024, 1023×768, 1024×768, 1152×800, light/dark; verify no horizontal overflow and no navigation jump.
- [ ] **Step 8: Suggested future commit:** `refactor: unify responsive app shell` (do not commit during this phase).

### Task A2: Consolidate PageHeader and ResponsiveToolbar contracts

**Files:**

- Create: none.
- Modify: `src/components/product/page.tsx`, `src/components/product/product-components.test.tsx`.
- Test: `src/components/product/product-components.test.tsx`.

**Interfaces:**

- Consumes: current `PageContainer`, `PageHeader`, `PageToolbar`, `OperationalToolbar`, `ResponsiveToolbar` alias and `StatSummary` consumers.
- Produces: backward-compatible header/toolbar props supporting short mobile descriptions, one primary action, contextual meta, date-navigation slot and responsive control grouping.

- [ ] **Step 1: Write failing behavior tests** for one semantic `h1`, hidden/reduced redundant description on narrow viewports, action order, toolbar labeling and `role=toolbar`.
- [ ] **Step 2: Run the focused component tests and confirm failure** for the new responsive contract.
- [ ] **Step 3: Implement compatible optional props** rather than changing existing required props; do not put headers in Cards.
- [ ] **Step 4: Verify consumers** in Calendar, Agenda, Team, Settings and Work Logs render without prop changes or duplicated headings.
- [ ] **Step 5: Run** `pnpm exec vitest run src/components/product/product-components.test.tsx` and `pnpm exec tsc --noEmit`.
- [ ] **Step 6: Browser QA** at 320, 768 and 1440 with and without primary actions, long titles and dark mode.
- [ ] **Step 7: Suggested future commit:** `refactor: consolidate responsive page headers` (do not commit now).

### Task A3: Make FilterBar and MobileFilterSheet one state-preserving pattern

**Files:**

- Create: none.
- Modify: `src/components/product/page.tsx`, `src/components/product/product-components.test.tsx`.
- Test: `src/components/product/product-components.test.tsx`.

**Interfaces:**

- Consumes: current `FilterBar`/`MobileFilterSheet` alias and existing Popover/Drawer primitives.
- Produces: progressive desktop Popover and mobile Drawer presentation with active count, accessible title, apply/close affordance and no duplicated filter state.

- [ ] **Step 1: Write failing tests** for zero/one/many active filters, accessible trigger name, mobile close/apply behavior, and children rendered once per surface.
- [ ] **Step 2: Run the focused test and confirm the missing behavior.**
- [ ] **Step 3: Evolve `FilterBar`** with compatible `activeCount`, `progressive`, `description` and `title` semantics; preserve current consumers and do not own domain filter state.
- [ ] **Step 4: Verify** that clearing remains the caller’s responsibility and no reset is triggered by merely opening/closing the surface.
- [ ] **Step 5: Run** focused tests and TypeScript.
- [ ] **Step 6: Browser QA** 320, 390, 820, 1280; verify search remains visible while secondary filters are progressive.
- [ ] **Step 7: Suggested future commit:** `refactor: standardize progressive filters` (do not commit now).

### Task A4: Stabilize ResponsiveSheet and StickyFormActions

**Files:**

- Create: none.
- Modify: `src/components/product/forms.tsx`, `src/components/product/product-components.test.tsx`, `src/app/globals.css` only if safe-area utility is missing.
- Test: `src/components/product/product-components.test.tsx` and affected form tests when they fail.

**Interfaces:**

- Consumes: current `ResponsiveSheet`, `FormSection`, `FormActions`/`StickyFormActions`, `ConfirmActionDialog` and Radix/Base UI focus behavior.
- Produces: one-scroll-owner contract, stable mobile header, sticky safe-area footer, tablet panel and desktop Sheet behavior.

- [ ] **Step 1: Write failing tests** for fullscreen mobile mode, footer visibility, disabled/pending controls and no duplicate scroll owner in the rendered form structure.
- [ ] **Step 2: Run tests and confirm the existing structure fails at least one contract.**
- [ ] **Step 3: Implement compatible `ResponsiveSheet` and `StickyFormActions` behavior** without changing `onOpenChange`, `open`, `title`, `description` or form action signatures.
- [ ] **Step 4: Verify focus restore and Escape** through the existing Drawer/Sheet primitives; do not implement a parallel modal.
- [ ] **Step 5: Run** product component tests plus `activity-form-panel.test.tsx`, `managed-user-sheet.test.tsx`, `administration-page.test.tsx`.
- [ ] **Step 6: Browser QA** at 320×568 with keyboard emulation, 768×1024 and 1280×800; verify the last field and CTA are both reachable.
- [ ] **Step 7: Suggested future commit:** `refactor: harden responsive form surfaces` (do not commit now).

### Task A5: Consolidate states, badges and detail metadata primitives

**Files:**

- Create: `src/components/product/detail-header.tsx`, `src/components/product/metadata-row.tsx`.
- Modify: `src/components/product/states.tsx`, `src/components/product/badges.tsx`, `src/components/product/details.tsx`, `src/components/product/product-components.test.tsx`, `src/lib/presentation/formatters.ts` only if an uncovered shared label is demonstrated.
- Test: `src/components/product/product-components.test.tsx`, `src/lib/presentation/formatters.test.ts`.

**Interfaces:**

- Consumes: existing state/badge/detail primitives and presentation formatters.
- Produces: `DetailHeader`, `MetadataRow`, non-card default states, semantic badges and a single presentation-label boundary for later features.

- [ ] **Step 1: Write failing tests** for natural status labels, `status=null → Registro disponible`, no raw enum in rendered copy, empty/error/loading semantics and `MetadataRow` label/value association.
- [ ] **Step 2: Run focused tests and confirm missing contracts.**
- [ ] **Step 3: Add `DetailHeader` and `MetadataRow`** as focused primitives; evolve `DetailSection`/`DetailField` rather than duplicating their responsibilities.
- [ ] **Step 4: Reduce default empty-state framing** without removing meaningful separation or actions; keep icon optional and accessible.
- [ ] **Step 5: Keep all status/date/customer mapping in `src/lib/presentation/formatters.ts`** and update tests only for demonstrated coverage gaps.
- [ ] **Step 6: Run** formatter/product tests and TypeScript.
- [ ] **Step 7: Browser QA** light/dark, empty/error/detail states at 320 and 1440.
- [ ] **Step 8: Suggested future commit:** `refactor: consolidate product state primitives` (do not commit now).

### Task A6: Standardize ResponsiveDataView and add MobileActionBar

**Files:**

- Create: `src/components/product/mobile-action-bar.tsx`.
- Modify: `src/components/product/data-view.tsx`, `src/components/product/product-components.test.tsx`, `src/app/globals.css` if required for safe-area stacking.
- Test: `src/components/product/product-components.test.tsx`.

**Interfaces:**

- Consumes: current `ResponsiveDataView` desktop/mobile slots and `Button`/`Separator` primitives.
- Produces: stable desktop/tablet/mobile data-view contract and `MobileActionBar({ primary, secondary?, label? })` with bottom-nav-safe positioning.

- [ ] **Step 1: Write failing tests** for exactly one active data presentation per viewport, accessible mobile action labeling and no CTA overlap with the shell.
- [ ] **Step 2: Run tests and confirm the action-bar contract is absent.**
- [ ] **Step 3: Implement `MobileActionBar`** without moving business actions into the client; it receives already-authorized elements.
- [ ] **Step 4: Evolve `ResponsiveDataView`** only as needed for an explicit tablet slot or shared class; preserve current `desktop`/`mobile` props.
- [ ] **Step 5: Run component tests and TypeScript.**
- [ ] **Step 6: Browser QA** Team/Work Log-like fixture at 320, 820, 1024 and 1440.
- [ ] **Step 7: Suggested future commit:** `feat: add responsive data and action primitives` (do not commit now).

### Task A7: Cross-cutting accessibility and theme contract

**Files:**

- Create: none.
- Modify: `src/app/globals.css`, relevant shared component tests, `src/components/layout/app-shell.test.tsx`.
- Test: shared component tests and shell tests.

**Interfaces:**

- Consumes: primitives from Tasks A1–A6 and existing theme tokens.
- Produces: focus-visible, reduced-motion, contrast and safe-area baseline for later phases.

- [ ] **Step 1: Add failing contract assertions** for icon-only labels, focus-visible presence, reduced-motion override and semantic status text.
- [ ] **Step 2: Run focused tests and confirm gaps.**
- [ ] **Step 3: Implement only shared CSS/ARIA fixes**; do not fix feature-specific layout here.
- [ ] **Step 4: Run tests and inspect light/dark keyboard flows.**
- [ ] **Step 5: Browser QA** keyboard in 320/768/1440 and reduced motion where the browser supports it.
- [ ] **Step 6: Suggested future commit:** `fix: harden shared accessibility foundations` (do not commit now).

### Task A8: Phase A integration gate

**Files:**

- Create: none.
- Modify: only shared files if a verified integration defect remains.
- Test: all files under `src/components/product/`, `src/components/layout/app-shell.test.tsx`, `src/hooks/use-mobile.test.ts`.

**Interfaces:**

- Consumes: all Phase A contracts.
- Produces: approved shared baseline for Phases B–E; no feature-specific redesign.

- [ ] **Step 1: Run** `pnpm exec vitest run src/components/product src/components/layout src/hooks/use-mobile.test.ts`.
- [ ] **Step 2: Run** `pnpm exec tsc --noEmit` and `pnpm lint`.
- [ ] **Step 3: Browser QA** all shell breakpoints in both themes, including permission-restricted navigation fixtures.
- [ ] **Step 4: Record unresolved visual or environment issues**; do not silently expand Phase A.
- [ ] **Step 5: Suggested future commit:** `test: verify responsive shell foundation` (do not commit now).

## Phase A completion gate

The phase is accepted when the AppShell has stable mobile/tablet/desktop structure, all shared primitives have behavior tests, consumers still compile, no feature lifecycle changed, and browser QA shows no horizontal overflow or sticky-CTA obstruction at 320, 768, 1023, 1024 and 1152+.

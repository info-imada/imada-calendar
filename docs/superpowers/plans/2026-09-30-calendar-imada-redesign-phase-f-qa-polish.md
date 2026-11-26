# Final QA and Visual Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the responsive, accessibility, theme, content-state and visual-consistency matrix for the completed redesign without adding new product features.

**Architecture:** Validate the integrated system through the real browser and existing automated tests. Apply only targeted fixes in already-owned components; do not introduce a new framework, data model, E2E system or infrastructure project. Keep infrastructure limitations explicit and separate from UX results.

**Tech Stack:** Next.js, React, TypeScript, Tailwind, ShadCN/Base UI, Vitest, Testing Library, browser DevTools/automation available in the repo, Node 22 if available or documented Node 24.18.0 fallback.

**Spec:** `docs/superpowers/specs/2026-09-30-calendar-imada-complete-redesign-design.md`

## Global Constraints

- Do not add product features or reopen approved IA/navigation decisions.
- Preserve RBAC, scopes, activity lifecycle, `work_logs`, `work_log_attachments`, notifications, email, PDF, export, R2 and `/e2e-action-probe`.
- Preserve Fase 1B pool/config baseline; do not change MariaDB infrastructure as part of visual polish.
- Use existing tests/browser tooling; do not mount a second E2E framework.
- Run controlled notification fixtures/tests only; never generate production events for QA.
- No Prisma/schema/config changes for visual defects.
- No production data, commit, push or deploy.

## Review Focus

1. A page with 0/1/many records must keep correct hierarchy and not confuse empty with error; test Task F1/F3.
2. 1023→1024→1152 must have stable shell modes and no clipping; test Task F1.
3. Light/dark and focus-visible states must preserve contrast and labels; test Task F2.
4. Long titles, descriptions, references and 4+ events must not create overflow or hidden primary actions; test Task F3.
5. Notification fixtures must prove user scope/read state/href without production events; test Task F4.

## Interfaces

- Consumes all Phase A–E contracts and tests.
- Produces a final QA evidence matrix, consolidated component inventory and a list of only real remaining gaps.
- Does not produce a new runtime subsystem.

## Tasks

### Task F1: Execute the complete route and responsive matrix

**Files:**

- Create: only evidence notes/screenshots under the existing QA documentation convention if the repository already has one; otherwise no new runtime file.
- Modify: feature-owned files only when a browser finding is reproduced and a focused test is added in the same task.
- Test: route/component tests selected by the reproduced defect.

**Interfaces:**

- Consumes: all routes and Phase A–E UI contracts.
- Produces: route matrix for Calendar, Activities, Work Logs, Team, Settings, Dashboard, Auth and Notifications.

- [ ] **Step 1: Crawl** `/calendar`, all Calendar modes, Activity create/edit/detail, `/work-logs` Register/History/detail, `/dashboard`, `/team`, `/settings`, login, access-pending, change-password and notification inbox using authorized local/test data.
- [ ] **Step 2: Capture** 320×568, 375×812, 390×844, 430×932, 768×1024, 820×1024, 1023×768, 1024×768, 1280×800 and 1440×900 where each route’s layout applies.
- [ ] **Step 3: For each reproduced defect, write a failing focused test** before changing the owning component.
- [ ] **Step 4: Implement the minimal fix** in the already-mapped phase file; do not redesign a new surface here.
- [ ] **Step 5: Re-run the focused test and repeat the screenshot at the same viewport.**
- [ ] **Step 6: Record PASS/FAIL/NOT VERIFIED** with cause for infrastructure, browser or data limitations.
- [ ] **Step 7: Suggested future commit:** `test: complete responsive route matrix` (do not commit now).

### Task F2: Verify accessibility, keyboard, focus, reduced motion and themes

**Files:**

- Create: none unless existing project convention requires a focused accessibility test file.
- Modify: already-owned components only for reproduced defects.
- Test: relevant `*.test.tsx` files for the failing component.

**Interfaces:**

- Consumes: shared ARIA/focus contracts from Phase A and every migrated dialog, Drawer, Sheet, tab, filter, table/list and notification surface.
- Produces: final keyboard/theme/accessibility evidence; no new accessibility dependency unless already present and required by the repo.

- [ ] **Step 1: Test keyboard journeys** for shell navigation, Calendar tabs, filters, Activity detail/form, Work Log active actions, Team/Settings sheets and notification inbox.
- [ ] **Step 2: Verify** focus-visible, focus restore, Escape, `aria-current`, icon-only labels, form error association and 44 px targets at mobile/tablet breakpoints.
- [ ] **Step 3: Toggle light/dark** and reduced motion; capture any contrast/focus defect with a focused failing test.
- [ ] **Step 4: Implement and verify only targeted accessibility/theme fixes.**
- [ ] **Step 5: Run affected tests and browser verification in both themes.**
- [ ] **Step 6: If physical touch or screen reader is available, execute it; otherwise record `NOT VERIFIED`, never PASS.**
- [ ] **Step 7: Suggested future commit:** `fix: close responsive accessibility gaps` (do not commit now).

### Task F3: Validate content density, performance signals and state separation

**Files:**

- Create: none.
- Modify: owning feature files only for reproduced defects; never alter `src/lib/database/` for UI symptoms.
- Test: affected component/read-model tests.

**Interfaces:**

- Consumes: `LoadingState`, `ErrorState`, `EmptyState`, presentation formatters, Calendar filter/model functions and responsive data views.
- Produces: evidence for 0/1/many data, long content, loading/error/empty separation and no obvious excessive re-render/query regression.

- [ ] **Step 1: Exercise** empty, one-row and many-row states, long Activity title, long description, long Work Log reference, many events and multiple attachments.
- [ ] **Step 2: Verify** loading skeleton stability, no false empty on error, no duplicate queries introduced by UI and no repeated filter recomputation beyond the existing model boundary.
- [ ] **Step 3: Write focused failing tests** for every reproduced state regression.
- [ ] **Step 4: Implement targeted polish** for density, spacing, truncation/accessibility and state copy; do not add features.
- [ ] **Step 5: Re-run focused tests and inspect browser console/network for errors attributable to the redesign.**
- [ ] **Step 6: Keep MariaDB 45028/errno 1203 classified as infrastructure if it recurs; verify only that the UI state remains actionable.**
- [ ] **Step 7: Suggested future commit:** `fix: polish dense and failure states` (do not commit now).

### Task F4: Validate controlled notification fixtures and permissions

**Files:**

- Create: no production data; use existing notification tests/fixtures or a focused test fixture file only if the repository convention requires it.
- Modify: `src/features/notifications/notification-inbox.test.tsx` or `src/app/actions/notifications.test.ts` only for missing behavior tests.
- Test: notification feature/action tests.

**Interfaces:**

- Consumes: `calendar_notifications`, `NotificationInboxData`, safe href resolver, read/read-all actions and current-user server scope.
- Produces: evidence for unread badge, one/all read, contextual navigation, empty/loading/error and permission isolation without production event generation.

- [ ] **Step 1: Prepare controlled fixture data in test scope** for activity/work-log/user notifications; do not insert into production or alter real users.
- [ ] **Step 2: Write failing tests** for current-user filtering, read state, read-all, invalid href fallback, dedupe and mobile/desktop presentation.
- [ ] **Step 3: Run tests and confirm failures.**
- [ ] **Step 4: Implement only the smallest notification UI/action correction.**
- [ ] **Step 5: Run notification tests and TypeScript.**
- [ ] **Step 6: Browser QA** with fixture data at 390 and 1280; record that no production events/emails were generated.
- [ ] **Step 7: Suggested future commit:** `test: verify scoped notification inbox` (do not commit now).

### Task F5: Final component consolidation and obsolete-variant audit

**Files:**

- Create: none.
- Modify: `src/components/layout/app-shell.tsx`, `src/components/product/page.tsx`, `src/components/product/forms.tsx`, `src/components/product/data-view.tsx`, `src/components/product/states.tsx`, `src/components/product/badges.tsx`, `src/components/product/details.tsx` only when a consumer inventory proves it is safe.
- Test: shared product/layout tests and all affected consumer tests.

**Interfaces:**

- Consumes: Phase A–E migrated consumers and shared contracts.
- Produces: explicit KEEP/EVOLVE/MERGE/DEPRECATE inventory with no permanently duplicated visual responsibility.

- [ ] **Step 1: Inventory imports/usages** of `PageHeader`, `OperationalToolbar`, `ResponsiveToolbar`, `FilterBar`, `ResponsiveSheet`, `FormActions`, `ResponsiveDataView`, states, badges and details.
- [ ] **Step 2: Identify obsolete variants** only where all consumers use the replacement contract; do not remove a compatibility alias prematurely.
- [ ] **Step 3: Write/adjust focused tests** for the replacement behavior before removing an alias or branch.
- [ ] **Step 4: Remove only proven dead presentation code**; never remove lifecycle, permission or integration code.
- [ ] **Step 5: Run full relevant tests and TypeScript/lint.**
- [ ] **Step 6: Browser smoke** Calendar, Activity, Work Logs, Team, Settings, Auth and Notifications after consolidation.
- [ ] **Step 7: Suggested future commit:** `refactor: remove obsolete product UI variants` (do not commit now).

### Task F6: Final verification and evidence handoff

**Files:**

- Create: QA evidence document only if the existing audit/QA convention requires an update; no new runtime files.
- Modify: the phase-owned documentation/evidence and only code files required by unresolved verified defects.
- Test: full repository suite and any existing browser/E2E tests.

**Interfaces:**

- Consumes: final runtime and all task evidence.
- Produces: truthful PASS/FAIL/NOT VERIFIED report and explicit remaining risks.

- [ ] **Step 1: Run with Node 22 if available; otherwise record the actual runtime and environment gap.**
- [ ] **Step 2: Run** `pnpm exec tsc --noEmit`.
- [ ] **Step 3: Run** `pnpm lint`.
- [ ] **Step 4: Run** `pnpm test -- --run`.
- [ ] **Step 5: Run** `pnpm build`.
- [ ] **Step 6: Run** `git diff --check`.
- [ ] **Step 7: Run existing Playwright/browser checks only if configured and authorized; do not claim E2E PASS when unavailable.**
- [ ] **Step 8: Publish the route/breakpoint/theme/accessibility matrix with real counts and remaining issues.**
- [ ] **Step 9: Confirm no schema/data/production changes, commit, push or deploy.**
- [ ] **Step 10: Suggested future commit:** `chore: record final redesign verification` (do not commit now).

## Phase F completion gate

The phase is accepted when every required route has a truthful breakpoint matrix, the shared components have no unowned duplicate responsibility, light/dark and keyboard checks are recorded, controlled notifications are validated without production side effects, and the final automated commands have real reported results.

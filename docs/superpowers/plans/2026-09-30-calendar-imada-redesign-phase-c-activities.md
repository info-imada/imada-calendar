# Activities and Forms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Activity Detail and Activity create/edit the contextual bridge between Calendar planning and Work Log execution while preserving every existing activity rule and server action.

**Architecture:** Evolve `ActivityDetailPanel` and `ActivityFormPanel` around Phase A `DetailHeader`, `MetadataRow`, `ResponsiveSheet` and `StickyFormActions`. Keep `ActivityWorkspaceModel`, `createActivity`, `updateActivity`, comments, status changes, cancellation, recurrence, overlap validation and capability checks unchanged.

**Tech Stack:** Next.js App Router, React, TypeScript, Tailwind, ShadCN/Base UI, React Hook Form/controlled inputs already in the feature, Zod where already used, Vitest, Testing Library and browser QA.

**Spec:** `docs/superpowers/specs/2026-09-30-calendar-imada-complete-redesign-design.md`

## Global Constraints

- Consume Phase A primitives and Phase B Calendar context; do not create local modal, badge, state or toolbar systems.
- Preserve all Activity Server Action payloads, validation, permission checks, recurrence, status changes, comments, audit and notifications.
- Preserve source-safe Work Log references and the CTA matrix: no link → start, active/pending → continue, completed/cancelled → view, unavailable read → available/view.
- Never interpret `status=null` as `Registro en curso`.
- Keep presentation normalization display-only; do not edit legacy values.
- No Work Log lifecycle, database, attachment or email changes in this phase.
- No production mutation, commit, push or deploy.

## Review Focus

1. A completed activity with a linked `status=null` work log must not show an active CTA; test Task C2.
2. A work-log link with numeric ID must remain `control_horario:<id>`; test Task C2.
3. Dirty form close must preserve the discard confirmation and values; test Tasks C3/C4.
4. Country/team/technician dependencies must not erase unrelated fields or bypass server validation; test Task C4.
5. Activity comments/status actions must remain capability-gated and pending-safe after card reduction; test Task C5.

## Interfaces

- Consumes Phase A `DetailHeader`, `MetadataRow`, `FormSection`, `ResponsiveSheet`, `StickyFormActions`, `StatusBadge`, `PriorityBadge` and `ErrorState`.
- Consumes Phase B `initialActivityId`, Calendar contextual navigation and `ActivityWorkspaceModel`.
- Produces a detail CTA contract consumed by Phase D Work Log return navigation:

```ts
type ActivityWorkLogCta =
  | { kind: "start"; href: string }
  | { kind: "continue"; href: string }
  | { kind: "view"; href: string; source: "CALENDAR" | "CONTROL_HORARIO" }
  | { kind: "available"; href: string; source: "CALENDAR" | "CONTROL_HORARIO" };
```

The implementation may keep this type internal to the activity feature if it is not shared as a runtime object; the behavior must be tested.

## Tasks

### Task C1: Replace detail header duplication with DetailHeader and metadata rows

**Files:**

- Create: none; use Phase A `src/components/product/detail-header.tsx` and `src/components/product/metadata-row.tsx`.
- Modify: `src/features/activities/activity-detail-panel.tsx`, `src/features/activities/activity-detail-panel.test.tsx`, `src/components/product/details.tsx` only if a shared compatibility prop is required.
- Test: `src/features/activities/activity-detail-panel.test.tsx`.

**Interfaces:**

- Consumes: `ActivityPresentation`, `DetailSection`, `DetailField`, presentation formatters and current `ResponsiveSheet`.
- Produces: detail hierarchy with one title, status, priority, schedule, technician, customer and location context without nested cards.

- [ ] **Step 1: Write failing tests** for heading hierarchy, normalized customer name, visible status/priority/date/technician and no raw legacy branding.
- [ ] **Step 2: Run the focused test and confirm current duplicated detail structure fails the new assertions.**
- [ ] **Step 3: Recompose the panel** using `DetailHeader`, `MetadataRow` and flat `DetailSection`; keep comments, audit and all action handlers.
- [ ] **Step 4: Preserve all action capabilities** and error feedback; no mutation logic moves client-side.
- [ ] **Step 5: Run** `pnpm exec vitest run src/features/activities/activity-detail-panel.test.tsx` and TypeScript.
- [ ] **Step 6: Browser QA** 390×844, 820×1024 and 1440×900, light/dark, long title and description.
- [ ] **Step 7: Suggested future commit:** `refactor: simplify activity detail hierarchy` (do not commit now).

### Task C2: Implement and test the contextual Activity → Work Log CTA matrix

**Files:**

- Create: none.
- Modify: `src/features/activities/activity-detail-panel.tsx`, `src/features/activities/activity-detail-panel.test.tsx`, `src/lib/presentation/formatters.ts` only if a missing indicator label is proven.
- Test: `src/features/activities/activity-detail-panel.test.tsx`, `src/lib/presentation/formatters.test.ts`.

**Interfaces:**

- Consumes: `activity.workLog`, `activity.capabilities`, `formatWorkLogIndicator`, `WorkLogSource` and explicit record-reference rules from `src/app/(app)/work-logs/page.tsx`.
- Produces: one authorized CTA with source-qualified href and available/active/completed semantics for Phase D.

- [ ] **Step 1: Write failing tests** for no link → `Iniciar registro`, active/pending → `Continuar registro`, completed/cancelled → `Ver registro`, numeric shared ID preservation and `status=null → Registro disponible`.
- [ ] **Step 2: Run tests and confirm the full matrix is not pinned.**
- [ ] **Step 3: Implement a single CTA decision branch** in the detail component or a pure local helper; do not infer source from ID format or duplicate links.
- [ ] **Step 4: Verify unauthorized users receive neither an enabled mutation CTA nor a misleading empty link.**
- [ ] **Step 5: Run activity detail/formatter tests and TypeScript.**
- [ ] **Step 6: Browser QA** open the detail from Agenda, Month, Week and Technician; test no link, active, completed and temporarily unavailable read states.
- [ ] **Step 7: Suggested future commit:** `fix: make activity work log actions source-safe` (do not commit now).

### Task C3: Reorganize ActivityFormPanel into semantic sections

**Files:**

- Create: none.
- Modify: `src/features/activities/activity-form-panel.tsx`, `src/features/activities/activity-form-panel.test.tsx`.
- Test: `src/features/activities/activity-form-panel.test.tsx`.

**Interfaces:**

- Consumes: current form fields, `ResponsiveSheet`, `FormSection`, `FormActions`, `ResponsiveDatePicker`, `TimePicker`, model catalogs and action payloads.
- Produces: `Información → Programación → Contexto → Asignación` visual order with required fields unchanged.

- [ ] **Step 1: Write failing tests** for section order, one-column mobile rendering, two-column desktop only for short related fields, and options advanced collapsed by default where safe.
- [ ] **Step 2: Run focused form tests and confirm the layout contract is absent.**
- [ ] **Step 3: Recompose JSX into semantic `FormSection`s**; preserve field names, validation, defaults, recurrence and existing controlled values.
- [ ] **Step 4: Keep help copy concise** and remove wrapper cards only where they do not communicate an interaction or validation boundary.
- [ ] **Step 5: Run form tests and TypeScript.**
- [ ] **Step 6: Browser QA** 320, 375, 430 with keyboard and dirty close; 768 tablet; 1280 desktop.
- [ ] **Step 7: Suggested future commit:** `refactor: organize activity form sections` (do not commit now).

### Task C4: Harden responsive form actions and catalog dependencies

**Files:**

- Create: none.
- Modify: `src/features/activities/activity-form-panel.tsx`, `src/features/activities/activity-form-panel.test.tsx`, `src/components/product/forms.tsx` only for Phase A contract defects.
- Test: `src/features/activities/activity-form-panel.test.tsx`.

**Interfaces:**

- Consumes: Phase A `StickyFormActions`/`ResponsiveSheet`, current country/team/technician dependency logic, dirty state and discard dialog.
- Produces: safe mobile/tablet footer and tested dependency behavior without changing the server contract.

- [ ] **Step 1: Write failing tests** for pending/disabled primary action, keyboard submit, field retention after dependency updates, safe dependent-field reset and discard confirmation.
- [ ] **Step 2: Run tests and confirm missing/fragile behavior.**
- [ ] **Step 3: Replace local footer layout with `StickyFormActions`** while preserving `createActivity`/`updateActivity` and `onCompleted` behavior.
- [ ] **Step 4: Verify country→team→technician reset rules** against current model; do not add defaults that change business semantics.
- [ ] **Step 5: Run focused tests, TypeScript and lint.**
- [ ] **Step 6: Browser QA** mobile keyboard, tablet Sheet and desktop Sheet/Dialog; inspect footer, scroll owner and focus restore.
- [ ] **Step 7: Suggested future commit:** `fix: make activity form actions resilient` (do not commit now).

### Task C5: Keep comments, history and contextual return actions coherent

**Files:**

- Create: none.
- Modify: `src/features/activities/activity-detail-panel.tsx`, `src/features/activities/activity-detail-panel.test.tsx`, `src/messages/common.ts` only for copy proven inconsistent with current product behavior.
- Test: `src/features/activities/activity-detail-panel.test.tsx`, relevant `src/app/actions/activities.test.ts` behavior tests.

**Interfaces:**

- Consumes: current comment/status/cancel/resync action results, audit visibility, toast/error conventions and Calendar deep-link context.
- Produces: flat summary/comments/history sections with pending, error, accessible tab behavior and return-to-context link.

- [ ] **Step 1: Write failing tests** for comment pending/error/success, capability-hidden actions, status label copy and return-to-calendar link.
- [ ] **Step 2: Run tests and confirm any missing feedback or label.**
- [ ] **Step 3: Migrate only presentation** to shared sections/tabs; retain action calls and permission gates.
- [ ] **Step 4: Verify the author does not gain a new notification or business side effect from this visual change.**
- [ ] **Step 5: Run activity detail/action tests and TypeScript.**
- [ ] **Step 6: Browser QA** comments/history on mobile and desktop, including error and no-audit-permission fixtures.
- [ ] **Step 7: Suggested future commit:** `refactor: streamline activity detail feedback` (do not commit now).

### Task C6: Phase C integration gate

**Files:**

- Create: none.
- Modify: only files owned by Tasks C1–C5 for verified defects.
- Test: Activity form/detail tests, activity action tests and route/deep-link coverage.

**Interfaces:**

- Consumes: Phase A/B primitives and Calendar entry points.
- Produces: approved Activity detail/form surface and an explicit handoff contract for Phase D.

- [ ] **Step 1: Run** focused tests, `pnpm exec tsc --noEmit` and `pnpm lint`.
- [ ] **Step 2: Browser QA** Activity opened from every Calendar view at 390, 820, 1024 and 1440, both themes.
- [ ] **Step 3: Verify** no Activity lifecycle, permissions, audit or server action payload changed.
- [ ] **Step 4: Record** any Work Log availability limitation without changing it in Phase C.
- [ ] **Step 5: Suggested future commit:** `test: verify activity context bridge` (do not commit now).

## Phase C completion gate

The phase is accepted when Activity Detail has one contextual CTA with source-safe behavior, the form is readable with one scroll owner and sticky actions, comments/history retain current behavior, and every Calendar entry point preserves activity context.

# Work Logs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign Registrar, jornada activa, Historial, detalle y adjuntos de Work Logs alrededor de la operación de campo sin cambiar lifecycle, fuente shared, permisos ni datos.

**Architecture:** Keep `WorkLogPage`, `WorkLogForm`, `WorkLogHistory`, `WorkLogDetail`, `WorkLogAttachments` and the neutral `WorkLogPresentation` model as the feature boundary. Use Phase A action/data-view/form primitives and the Phase C activity context. UI changes never write directly to Laravel tables or infer source from ID; all mutations continue through existing Server Actions/API.

**Tech Stack:** Next.js App Router, React, TypeScript, Tailwind, ShadCN/Base UI, React Hook Form, Zod, R2 upload routes, Vitest, Testing Library and browser QA.

**Spec:** `docs/superpowers/specs/2026-09-30-calendar-imada-complete-redesign-design.md`

## Global Constraints

- Preserve `work_logs` as source of truth for shared work logs and `work_log_attachments` for shared metadata.
- Preserve `WorkLogSource`, source-qualified `historyId`, string serialization of numeric IDs and server-side ownership/capabilities.
- Preserve `startWorkLog`, `saveWorkLogDraft`, `finishWorkLog`, `completeWorkLog`, cancel/unlink behavior, activity sync, audit, outbox, PDF, email and export contracts.
- Preserve existing attachment MIME/size limits, R2 routing, signed URL capability and source explicitness.
- Do not add fallback inserts to `calendar_work_logs` when shared writes are active.
- Consume Phase A/B/C interfaces; no duplicate status, filter, modal or responsive table systems.
- Treat MariaDB connection rejection as an error state, not as empty history or a permission decision.
- No schema, Prisma, lifecycle or production-data change.

## Review Focus

1. Active work log must be visible before notes/evidence and must never offer an unauthorized lifecycle action; test Task D1/D2.
2. `control_horario:71` must stay numeric/source-qualified in history, detail and links; test Task D3/D4.
3. A MariaDB/read-model failure must not render `0 registros`; test Task D6.
4. Mobile keyboard, camera and sticky action bar must coexist without hiding fields; test Tasks D2/D5.
5. An image, PDF and video must render as different attachment treatments while respecting limits and capability URLs; test Task D5.

## Interfaces

- Consumes Phase A `ViewportMode`, `ResponsiveDataView`, `ResponsiveSheet`, `StickyFormActions`, `MobileActionBar`, states and badges.
- Consumes Phase C activity context/deep-link behavior.
- Consumes existing `WorkLogWorkspaceModel`, `WorkLogHistoryModel`, `WorkLogPresentation`, `WorkLogSource` and Server Actions.
- Produces no new business API; it produces a consistent presentation of the existing work-log model and a tested return context to Calendar/Activity.

## Tasks

### Task D1: Simplify WorkLogPage registration entry and context summary

**Files:**

- Create: none.
- Modify: `src/features/work-logs/work-log-page.tsx`, `src/features/work-logs/work-log-page.test.tsx`, `src/features/work-logs/work-log-form.tsx`, `src/app/(app)/work-logs/page.tsx` only for tested query-context behavior.
- Test: `src/features/work-logs/work-log-page.test.tsx`, `src/features/work-logs/work-log-form.test.tsx`.

**Interfaces:**

- Consumes: `initialActivityId`, `initialWorkLogId`, `initialHistoryId`, `initialFilters`, `WorkLogWorkspaceModel` and source-safe route parsing.
- Produces: Register/History separation with initial Activity context and a compact summary before fields.

- [ ] **Step 1: Write failing tests** for no activity selected (only selector), selected activity (prefilled context), active work log (priority state) and history query selecting History.
- [ ] **Step 2: Run focused tests and confirm the visual state contract is incomplete.**
- [ ] **Step 3: Recompose `WorkLogPage`/`WorkLogForm`** without changing action payloads or model fetches.
- [ ] **Step 4: Ensure Activity, customer, location, reference and technician are visible once and never re-selected unnecessarily.**
- [ ] **Step 5: Run tests and TypeScript.**
- [ ] **Step 6: Browser QA** 320, 390, 820, 1280 with no selection, selected activity, active record and completed record.
- [ ] **Step 7: Suggested future commit:** `refactor: clarify work log registration entry` (do not commit now).

### Task D2: Prioritize active work log, timer and lifecycle actions

**Files:**

- Create: none.
- Modify: `src/features/work-logs/work-log-form.tsx`, `src/features/work-logs/work-log-timer.tsx`, `src/features/work-logs/work-log-form.test.tsx`, `src/features/work-logs/work-log-timer.test.tsx`.
- Test: the two existing test files.

**Interfaces:**

- Consumes: `WorkLogTimer`, `WorkLogPresentation.capabilities`, existing `run()` transition/toast path and Phase A `StickyFormActions`/`MobileActionBar`.
- Produces: state-first active layout with timer, next-step copy and authorized Save/Finish/Complete actions.

- [ ] **Step 1: Write failing tests** for `IN_PROGRESS`, `COMPLETION_PENDING`, `COMPLETED`, `CANCELLED`, disabled duplicate submission and capability-hidden buttons.
- [ ] **Step 2: Run tests and confirm the current layout/actions do not pin the priority contract.**
- [ ] **Step 3: Reorder active state before work/evidence sections** and keep `formatWorkLogStatus()` as the only status label source.
- [ ] **Step 4: Replace footer with `StickyFormActions`/`MobileActionBar`** while preserving Server Action arguments and `router.refresh()` behavior.
- [ ] **Step 5: Verify save does not become an email feature and no lifecycle transition is added.**
- [ ] **Step 6: Run tests, TypeScript and lint.**
- [ ] **Step 7: Browser QA** mobile keyboard and safe-area, tablet panel, desktop active layout, both themes.
- [ ] **Step 8: Suggested future commit:** `refactor: prioritize active work log state` (do not commit now).

### Task D3: Migrate Work Log history to ResponsiveDataView

**Files:**

- Create: none.
- Modify: `src/features/work-logs/work-log-history.tsx`, `src/features/work-logs/work-log-filters.tsx`, `src/features/work-logs/work-log-history.test.tsx`, `src/features/work-logs/work-log-filters.test.tsx`.
- Test: the two existing test files.

**Interfaces:**

- Consumes: `WorkLogHistoryModel`, `WorkLogPresentation`, filter URL contract, `ResponsiveDataView`, presentation formatters and `WorkLogDetail`.
- Produces: desktop table, tablet essential columns and mobile list with date/customer/reference/technician/duration/status/detail.

- [ ] **Step 1: Write failing tests** for desktop/mobile rendering, filter URL preservation, pagination, empty result and source-qualified highlighted record.
- [ ] **Step 2: Run focused tests and confirm the new list/table contract is absent.**
- [ ] **Step 3: Implement the two presentations through `ResponsiveDataView`** with one action source and no duplicated permission checks.
- [ ] **Step 4: Keep refresh/export secondary and keep customer/status/date labels centralized.**
- [ ] **Step 5: Run history/filter tests and TypeScript.**
- [ ] **Step 6: Browser QA** 320, 375, 430, 768, 1024, 1280; 0/1/51 records, long reference and active filters.
- [ ] **Step 7: Suggested future commit:** `feat: make work log history responsive` (do not commit now).

### Task D4: Simplify WorkLogDetail and source-safe return navigation

**Files:**

- Create: none.
- Modify: `src/features/work-logs/work-log-detail.tsx`, `src/features/work-logs/work-log-detail.test.tsx`, `src/features/work-logs/work-log-types.ts` only if a presentation field is genuinely missing.
- Test: `src/features/work-logs/work-log-detail.test.tsx`, `src/lib/activities/shared-work-log-summary.test.ts` where the activity indicator contract is affected.

**Interfaces:**

- Consumes: `WorkLogPresentation`, `WorkLogSource`, `historyId`, `activity` link and presentation formatters.
- Produces: flat detail hierarchy, source-safe link, `IMADA` display normalization and Activity return CTA.

- [ ] **Step 1: Write failing tests** for numeric `control_horario:71`, Calendar CUID, status/date/duration labels, no raw ISO, no visible `Control Horario` branding and return-to-activity href.
- [ ] **Step 2: Run tests and confirm the new presentation assertions.**
- [ ] **Step 3: Recompose detail with `DetailHeader`/`MetadataRow`** and preserve read-only capability messaging for shared historical records.
- [ ] **Step 4: Ensure links never parse IDs by shape and do not expose internal connection/table names.**
- [ ] **Step 5: Run detail/shared-summary tests and TypeScript.**
- [ ] **Step 6: Browser QA** detail for numeric 71 and Calendar record at 390/820/1440.
- [ ] **Step 7: Suggested future commit:** `refactor: clarify source-neutral work log detail` (do not commit now).

### Task D5: Consolidate attachment capture and responsive evidence presentation

**Files:**

- Create: none.
- Modify: `src/features/work-logs/work-log-attachments.tsx`, `src/features/work-logs/work-log-attachments.test.tsx`, `src/features/work-logs/work-log-form.tsx` only to place the attachment section in the active flow.
- Test: `src/features/work-logs/work-log-attachments.test.tsx`, `src/app/api/work-logs/attachments/presign/route.test.ts`, `src/app/api/work-logs/[workLogId]/attachments/[attachmentId]/route.ts` only if a route regression is proven.

**Interfaces:**

- Consumes: existing `WorkLogAttachments` props, `WorkLogSource`, MIME/size constants, presign/upload routes, R2 capability URL and `ResponsiveSheet`.
- Produces: camera-first mobile controls, compact dropzone desktop, image/document/video differentiation, progress/retry/error and no signed URL persistence.

- [ ] **Step 1: Write failing tests** for image preview, PDF/document metadata, video link treatment, max count/size/MIME, source-qualified routing and upload failure retry.
- [ ] **Step 2: Run focused attachment tests and confirm any missing behavior.**
- [ ] **Step 3: Recompose only the client presentation**; preserve upload/presign route calls, attachment IDs, R2 object references and server capability checks.
- [ ] **Step 4: Verify mobile camera input and desktop file input use the same upload function, preventing duplicate state.**
- [ ] **Step 5: Run attachment/route tests, TypeScript and lint.**
- [ ] **Step 6: Browser QA** 320, 430, 768, 1280 with synthetic image/PDF/video, upload progress, rejection and retry.
- [ ] **Step 7: Suggested future commit:** `refactor: streamline responsive work log evidence` (do not commit now).

### Task D6: Harden Work Log loading, error, empty and return context

**Files:**

- Create: none.
- Modify: `src/app/(app)/work-logs/loading.tsx`, `src/app/(app)/work-logs/error.tsx`, `src/features/work-logs/work-log-page.tsx`, `src/features/work-logs/work-log-history.tsx`, `src/features/work-logs/work-log-form.tsx`, `src/features/work-logs/work-log-page.test.tsx`.
- Test: `src/app/(app)/work-logs/page.test.tsx`, `src/features/work-logs/work-log-page.test.tsx`, `src/features/work-logs/work-log-history.test.tsx`.

**Interfaces:**

- Consumes: route error boundary, `ErrorState`, `LoadingState`, existing read-model errors, query context and Phase C Activity links.
- Produces: explicit retry/error distinction, no false empty state on MariaDB failure, return-to-calendar/activity feedback.

- [ ] **Step 1: Write failing tests** for loading skeleton, read-model failure, permission denial, empty history and retry affordance; assert that `45028`/SQL text is not rendered.
- [ ] **Step 2: Run tests and confirm error/empty distinction.**
- [ ] **Step 3: Implement error/loading/empty composition** without catching a data-source failure as `AccessDenied` and without querying a second source from UI.
- [ ] **Step 4: Preserve source-safe `record`, `workLog`, `activity`, filters and page params.**
- [ ] **Step 5: Run focused tests, TypeScript and lint.**
- [ ] **Step 6: Browser QA** 320/375/430/768/1024/1280 with controlled failure, empty and populated states; retry after server recovery if available.
- [ ] **Step 7: Suggested future commit:** `fix: distinguish work log data errors from empty state` (do not commit now).

### Task D7: Phase D integration gate

**Files:**

- Create: none.
- Modify: only files owned by Tasks D1–D6 for verified defects.
- Test: all Work Log feature tests, source-summary/formatter tests and attachment route tests.

**Interfaces:**

- Consumes: Phase A shared data/form primitives and Phase C activity context.
- Produces: approved Work Log presentation for Phase E notification links and Phase F final QA.

- [ ] **Step 1: Run** focused Work Log tests, `pnpm exec tsc --noEmit`, `pnpm lint` and `git diff --check`.
- [ ] **Step 2: Browser QA** complete Register → active → save → finish/complete read-only contract where the environment permits; do not create production data.
- [ ] **Step 3: Verify no Server Action signature, source discriminator, shared table or attachment route changed.**
- [ ] **Step 4: Record MariaDB availability limitations explicitly.**
- [ ] **Step 5: Suggested future commit:** `test: verify responsive work log surfaces` (do not commit now).

## Phase D completion gate

The phase is accepted when Register prioritizes the active state, History and Detail are source-neutral and responsive, attachments are differentiated and capability-safe, errors are not empty states, and Activity/Calendar return context works without changing lifecycle or database source of truth.

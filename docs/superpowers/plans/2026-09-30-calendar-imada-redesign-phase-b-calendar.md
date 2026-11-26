# Calendar Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `/calendar` into the approved Calendar-first workspace with explicit mobile, tablet and desktop presentations for Agenda, Mes, Semana and Técnicos.

**Architecture:** Keep `CalendarWorkspace`, `AgendaView`, `calendar-model` and `ActivityWorkspaceModel` as the existing feature boundary. Centralize calendar filter state in one feature-owned model, preserve the React Big Calendar desktop engine, and render explicit list/day/resource alternatives below the tablet threshold instead of shrinking a desktop grid.

**Tech Stack:** Next.js App Router, React, TypeScript, Tailwind, ShadCN/Base UI, React Big Calendar, date-fns, dnd-kit, Vitest, Testing Library and browser QA.

**Spec:** `docs/superpowers/specs/2026-09-30-calendar-imada-complete-redesign-design.md`

## Global Constraints

- Consume Phase A shared contracts; do not create feature-local copies of shell, header, filters, states or action bars.
- Preserve `ActivityWorkspaceModel`, activity read model, activity permissions, drag/drop and slot creation behavior.
- Keep Agenda as the default view and `/activities` redirect compatibility.
- Preserve date/timezone formatting, customer normalization and work-log indicator semantics.
- Keep off-hours/all-day events reachable; default desktop schedule remains 07:00–19:00 with explicit full-day control.
- Do not modify Work Log lifecycle, shared writers, attachments, notifications, schema or MariaDB pools.
- No production mutation, commit, push or deploy.

## Review Focus

1. Filter state must survive view/date changes and have only one owner; test in Task B1.
2. Mobile Month/Week/Technician must not render an unreadable seven-column resource grid; test in Tasks B3–B5.
3. Off-hours events must remain discoverable when the operational window is shown; test in Tasks B3/B4.
4. Four or more overlapping events must use `+N más`, popup or list without page overflow; test in Task B3.
5. Activities lacking a work-log link must expose only the authorized contextual action and not invent a status; test in Task B6.

## Interfaces

- Consumes Phase A `ViewportMode`, `PageHeader`, `ResponsiveToolbar`, `FilterBar`, `MobileFilterSheet`, `EmptyState`, `ErrorState`, `LoadingState`, `StatusBadge`, `PriorityBadge` and `MobileActionBar`.
- Consumes current `ActivityWorkspaceModel`, `CalendarMode`, `CalendarEvent`, `TechnicianResource`, `buildCalendarEvents()` and `buildTechnicianResources()`.
- Produces a single feature-level `CalendarFilterState` and compatible `CalendarWorkspace` view behavior consumed by Phase C.

```ts
type CalendarFilterState = {
  countryId: string;
  technicianId: string;
  search: string;
};
```

## Tasks

### Task B1: Consolidate Calendar mode, date and filter state

**Files:**

- Create: none unless a pure helper is proven necessary; prefer `src/features/calendar/calendar-model.ts`.
- Modify: `src/features/calendar/calendar-model.ts`, `src/features/calendar/calendar-workspace.tsx`, `src/features/calendar/calendar-workspace.test.tsx`, `src/app/(app)/calendar/page.tsx` only for validated query-state compatibility.
- Test: `src/features/calendar/calendar-model.test.ts`, `src/features/calendar/calendar-workspace.test.tsx`.

**Interfaces:**

- Consumes: Phase A `ViewportMode`/toolbar/filter contracts and current query `view`/`activityId`.
- Produces: one `CalendarFilterState`, stable `CalendarMode`, date navigation and active-filter count shared by all modes.

- [ ] **Step 1: Write failing tests** for preserving `view`, `activityId`, search/country/technician filters through mode/date changes and clearing only active filters.
- [ ] **Step 2: Run focused calendar tests and confirm duplicate/local filter behavior fails.**
- [ ] **Step 3: Implement the minimum pure state helpers** in `calendar-model.ts`; keep transient UI open/close state local to the workspace and domain filters in one state object.
- [ ] **Step 4: Migrate `CalendarWorkspace` toolbar and date controls** to the state contract; preserve server-loaded model and permissions.
- [ ] **Step 5: Run** `pnpm exec vitest run src/features/calendar/calendar-model.test.ts src/features/calendar/calendar-workspace.test.tsx` and TypeScript.
- [ ] **Step 6: Browser QA** 390, 820, 1024, 1440; switch every mode with filters active and confirm context remains.
- [ ] **Step 7: Suggested future commit:** `refactor: unify calendar filter state` (do not commit now).

### Task B2: Reorder Agenda content and progressive filters

**Files:**

- Create: none.
- Modify: `src/features/agenda/agenda-view.tsx`, `src/features/agenda/agenda-view.test.tsx`, `src/features/agenda/agenda-state.ts`, `src/app/globals.css` only for validated density defects.
- Test: `src/features/agenda/agenda-view.test.tsx`, `src/features/agenda/agenda-state.test.ts`.

**Interfaces:**

- Consumes: Phase A PageHeader/ResponsiveToolbar/FilterBar/MobileFilterSheet/ResponsiveDataView and current `AgendaQuickFilter`/`AgendaViewMode`.
- Produces: Agenda with visible search, at most two primary quick filters on narrow mobile, secondary filters progressive, list/kanban actions preserved.

- [ ] **Step 1: Write failing tests** for mobile quick-filter priority, active-count correctness, search-first order, list/kanban persistence and no loss of `clearFilters()` behavior.
- [ ] **Step 2: Run tests and confirm the current simultaneous controls violate the contract.**
- [ ] **Step 3: Recompose the Agenda toolbar** without changing the filter predicates, dnd-kit IDs or server action call.
- [ ] **Step 4: Replace unnecessary list wrapper cards with separators/rows** while keeping draggable activity cards only in kanban.
- [ ] **Step 5: Preserve `formatWorkLogIndicator`, `normalizeActivityTitle`, `normalizeCustomerDisplayName`, status/priority labels and authorized action menu.
- [ ] **Step 6: Run focused Agenda tests and TypeScript.**
- [ ] **Step 7: Browser QA** 320, 375, 390, 430 and 1280 in both themes with 0, 1 and many activities, long title and active filters.
- [ ] **Step 8: Suggested future commit:** `feat: simplify agenda workspace controls` (do not commit now).

### Task B3: Implement the mobile Month alternative

**Files:**

- Create: none; keep the alternative in `src/features/calendar/calendar-workspace.tsx` unless an existing calendar presentation file is discovered during implementation.
- Modify: `src/features/calendar/calendar-workspace.tsx`, `src/features/calendar/calendar-workspace.test.tsx`, `src/features/calendar/calendar-model.test.ts`, `src/app/globals.css` for calendar-specific styles only.
- Test: `src/features/calendar/calendar-workspace.test.tsx`, `src/features/calendar/calendar-model.test.ts`.

**Interfaces:**

- Consumes: `CalendarEvent[]`, `CalendarMode`, active filters, `DetailHeader`/state primitives and current `onSelectEvent` behavior.
- Produces: mobile Month mini-calendar/day selection/list, desktop grid with `+N más`, shared event/detail navigation.

- [ ] **Step 1: Write failing tests** for selected day, event grouping, `+N` overflow, empty day, long title and event tap opening the existing detail.
- [ ] **Step 2: Run tests and confirm the explicit mobile alternative is absent.**
- [ ] **Step 3: Implement mobile Month as day selection plus chronological list**; do not render a shrunken seven-column grid.
- [ ] **Step 4: Keep desktop React Big Calendar month view** and configure readable event content, popup/focus and off-month behavior without changing data.
- [ ] **Step 5: Run focused tests and TypeScript.**
- [ ] **Step 6: Browser QA** 320, 390, 768, 1024 and 1440 with 0/1/4+ events on one day and long titles; verify no page overflow.
- [ ] **Step 7: Suggested future commit:** `feat: add usable mobile month calendar` (do not commit now).

### Task B4: Implement Week mobile/day and tablet/desktop timeline modes

**Files:**

- Create: none.
- Modify: `src/features/calendar/calendar-workspace.tsx`, `src/features/calendar/calendar-workspace.test.tsx`, `src/app/globals.css`.
- Test: `src/features/calendar/calendar-workspace.test.tsx`.

**Interfaces:**

- Consumes: `ViewportMode`, date navigation, `CalendarEvent[]`, existing React Big Calendar props, `showFullDay` and slot selection.
- Produces: mobile day agenda, tablet readable schedule, desktop 07:00–19:00 timeline with explicit full-day reveal.

- [ ] **Step 1: Write failing tests** for mobile previous/next day, selected day list, off-hours visibility, full-day toggle and desktop timeline props.
- [ ] **Step 2: Run tests and confirm current compact behavior does not distinguish tablet structurally.**
- [ ] **Step 3: Implement mobile Week as day navigation/list** and tablet as reduced/horizontally scrollable schedule only when it preserves readability.
- [ ] **Step 4: Preserve desktop `min`, `max`, `scrollToTime`, all-day, overlap, current-time, selection and create-slot behavior.
- [ ] **Step 5: Run focused tests and TypeScript.**
- [ ] **Step 6: Browser QA** 390, 768, 820, 1024, 1280, 1440; include events before 07:00, after 19:00, all-day and overlapping events.
- [ ] **Step 7: Suggested future commit:** `feat: add responsive week calendar modes` (do not commit now).

### Task B5: Implement Technician selector and resource alternatives

**Files:**

- Create: none.
- Modify: `src/features/calendar/calendar-workspace.tsx`, `src/features/calendar/calendar-model.ts`, `src/features/calendar/calendar-workspace.test.tsx`, `src/features/calendar/calendar-model.test.ts`.
- Test: the two calendar test files.

**Interfaces:**

- Consumes: `buildTechnicianResources()`, `UNASSIGNED_RESOURCE_ID`, technician filter state and Phase A Select/toolbar contracts.
- Produces: mobile technician selector + vertical agenda, tablet reduced resource view, desktop resource calendar including `Sin asignar`.

- [ ] **Step 1: Write failing tests** for selected technician, `Sin asignar`, empty resource, resource event filtering and detail opening.
- [ ] **Step 2: Run tests and confirm multi-column mobile is not the target behavior.**
- [ ] **Step 3: Implement the mobile selector/list and tablet reduced resource presentation** while leaving desktop resource props and permissions intact.
- [ ] **Step 4: Verify changing technician does not erase country/search/date filters.**
- [ ] **Step 5: Run tests and TypeScript.**
- [ ] **Step 6: Browser QA** 390, 820, 1024 and 1440 with named technicians, no technicians and unassigned events.
- [ ] **Step 7: Suggested future commit:** `feat: add responsive technician calendar view` (do not commit now).

### Task B6: Preserve Activities compatibility and contextual list entry

**Files:**

- Create: none.
- Modify: `src/app/(app)/activities/page.tsx` only if query compatibility needs it, `src/app/(app)/activities/[activityId]/route.ts`, `src/app/(app)/calendar/page.tsx`, `src/features/agenda/agenda-view.tsx`, related tests.
- Test: `src/app/actions/activities.test.ts` only if route behavior is covered there; otherwise add focused route/agenda tests at the existing test locations.

**Interfaces:**

- Consumes: current `/activities` redirect, activity detail redirect, `initialActivityId`, Calendar mode/query contract and server permission checks.
- Produces: one compatible Activity list entry point and event/detail navigation with no duplicate operational model.

- [ ] **Step 1: Write failing tests** for `/activities → /calendar?view=agenda`, deep-link `activityId`, authorized/unauthorized detail redirect and preserved source-safe CTA handoff.
- [ ] **Step 2: Run tests and confirm any route/query mismatch.**
- [ ] **Step 3: Implement only compatibility changes demonstrated by tests**; do not create a new Activities data fetch or route UI.
- [ ] **Step 4: Run route/agenda tests and TypeScript.**
- [ ] **Step 5: Browser QA** open from Calendar list, Month, Week, Technician and `/activities`; use browser back and direct deep links.
- [ ] **Step 6: Suggested future commit:** `fix: keep activities entry contextual to calendar` (do not commit now).

### Task B7: Phase B integration gate

**Files:**

- Create: none.
- Modify: only files owned by Tasks B1–B6 for verified defects.
- Test: `src/features/calendar/calendar-model.test.ts`, `src/features/calendar/calendar-workspace.test.tsx`, `src/features/agenda/agenda-state.test.ts`, `src/features/agenda/agenda-view.test.tsx` and route tests.

**Interfaces:**

- Consumes: all Phase B outputs.
- Produces: approved Calendar workspace for Phase C contextual Activity work.

- [ ] **Step 1: Run focused calendar/agenda tests, TypeScript and lint.**
- [ ] **Step 2: Browser QA** all assigned breakpoints and both themes with sparse/dense data.
- [ ] **Step 3: Verify permissions and activity action menus through a restricted fixture.**
- [ ] **Step 4: Record unresolved infra or browser gaps; do not add Work Log visuals here.**
- [ ] **Step 5: Suggested future commit:** `test: verify responsive calendar workspace` (do not commit now).

## Phase B completion gate

The phase is accepted when Calendar has one filter owner, Agenda is content-first, mobile Month/Week/Technician are not desktop grids, tablet is intentional, desktop retains full calendar capabilities, all activities remain reachable, and Activity Detail opens through the existing authorized path.

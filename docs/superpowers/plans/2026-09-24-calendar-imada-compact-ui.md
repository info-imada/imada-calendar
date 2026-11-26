# Calendar IMADA Compact UI Implementation Plan

> **For agentic workers:** Execute each phase in order, with a failing focused test when behavior changes and a verification run after each phase. Work on `master` as required by this repository; do not create a worktree or commit, push or deploy.

**Goal:** Make every Calendar IMADA route easy to use on mobile, tablet and desktop with a shared compact visual system.

**Architecture:** Reuse the product components in `src/components/product/` and the installed ShadCN/Base UI primitives. Alter client presentation and CSS while preserving server read models, actions, permission checks, Prisma and integrations. React Big Calendar remains the desktop engine; mobile uses explicit agenda variants fed by the same events.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind 4, ShadCN/Base UI, React Big Calendar, Vitest, Testing Library, Playwright opt-in.

**Spec:** `docs/superpowers/specs/2026-09-24-calendar-imada-compact-ui-design.md`

## Global constraints

- Mobile-first: verify 320×568, 375×812, 430×932, 768×1024, 1024×768, 1280×800 and 1440×900, both themes.
- Keep RBAC, scopes, shared `work_logs`, activity lifecycle, notifications, email, PDF, attachments, R2 and exports unchanged.
- No Prisma/schema/migration change for this visual task. No commit, push or deploy.
- Do not modify `/e2e-action-probe` or weaken its guard.
- Preserve the dirty worktree; inspect overlapping files before each edit.
- User-visible customer `IMADA — Control Horario` becomes `IMADA` through the presentation helper only.

## Review focus

- 320 px viewport with keyboard open: CTA remains reachable and the last field is not obscured.
- Long activity title or reference: event and list text do not create page overflow and the full title remains available in detail.
- Event before 07:00 or after 19:00: the compact calendar still exposes it through full-day control or mobile list.
- User without mutation permission: the redesign does not expose an enabled action or bypass server permission.
- A work log with numeric shared ID: history/detail/attachments keep the explicit source and do not confuse it with a Calendar CUID.

## Shared interfaces and checkpoints

The first phase evolves `PageHeader`, `OperationalToolbar`, `FilterBar`, `ResponsiveDataView`, `FormSection`, `FormActions` and `ResponsiveSheet` compatibly so every later phase can consume them without prop migrations. `normalizeCustomerDisplayName` in `src/lib/presentation/formatters.ts` is the sole display transformation used by Agenda, Calendar, work logs and detail. Each phase: inspect its tests, write a focused failing test for changed behavior, implement, run the focused test and `pnpm exec tsc --noEmit`; record any unresolved visual issue before moving on. For CSS-only adjustments, verify rendered breakpoints instead of mirroring class names in tests.

### Phase 1 — Layout, navigation and shared primitives

**Files:** `src/components/layout/app-shell.tsx`, `src/components/product/{page,forms,data-view,states,badges}.tsx`, `src/app/globals.css`, related `*.test.tsx`.

**UX:** Compact header and bottom navigation with touch targets; allow description to wrap or hide only where it is redundant. Add compatible toolbar/filter and section variants; eliminate repeated Card framing. Keep the bell, authorized links and theme switch.

**Risk / preserve:** All consumers render through these primitives; preserve existing props, route visibility and `aria-current`.

**Breakpoints:** 320, 375, 430, 768, 1024, 1280, 1440; both themes.

**Tests:** AppShell authorized link/bell/navigation; shared component render and focus; visual overflow check. `pnpm exec vitest run src/components/product src/components/layout` then TypeScript.

### Phase 2 — Calendar

**Files:** `src/features/calendar/{calendar-workspace,calendar-model}.tsx`, `src/features/calendar/*.test.tsx`, `src/app/globals.css`.

**UX:** Toolbar groups period/view/filters. Month has lighter cells and readable events; week/technicians open to 07:00–19:00 with explicit full-day reveal. Mobile month/day, week/day and technician/day use distinct event lists and navigation, with no seven-column shrink.

**Risk / preserve:** Recurrence, slot creation, event positioning, selection and resource filtering are untouched; all-day/off-hours events remain discoverable.

**Breakpoints:** 320, 375, 430 list and day controls; 768 scroll surface; 1024/1280/1440 grid.

**Tests:** Mode transitions, off-hours visibility, selected event opens detail, filters and period navigation; visual screenshot at each breakpoint; TypeScript.

### Phase 3 — Create/edit activity

**Files:** `src/features/activities/activity-form-panel.tsx`, `src/features/activities/activity-form-panel.test.tsx`, `src/components/product/forms.tsx` only if shared behavior requires it.

**UX:** Keep required fields but reduce decision load: contextual defaults, country→team→technician dependencies, advanced options collapsed, concise help, sticky CTA and usable full-screen mobile sheet.

**Risk / preserve:** Validation, recurrence, overlap, permission errors and all existing action payloads; unsaved values survive navigation across steps.

**Breakpoints:** 320/375/430 with keyboard, 768 tablet, 1280 desktop.

**Tests:** Step validation, keyboard submit, field retention, dependency reset, edit mode and pending state; manual form scroll/focus; TypeScript.

### Phase 4 — Activities and detail

**Files:** `src/features/agenda/{agenda-view,agenda-state}.tsx`, `src/features/activities/activity-detail-panel.tsx`, relevant tests, `src/lib/presentation/formatters.ts` only for existing display helper use.

**UX:** Visible search and view choice, progressive filters, denser list and kanban cards. Mobile status selector/list. Detail starts with status, schedule, assignee and linked work log, followed by comments/audit.

**Risk / preserve:** Drag/drop, status override, update/cancel/permissions and comment actions; normalization is display-only.

**Breakpoints:** 320/375/430 single column, 768 status navigation, 1024/1280 kanban.

**Tests:** List/kanban navigation, display normalization, drag permissions, detail/comment and long titles; keyboard and visual.

### Phase 5 — Work logs: register

**Files:** `src/features/work-logs/{work-log-page,work-log-form,activity-combobox,work-log-attachments,work-log-timer}.tsx`, corresponding tests.

**UX:** Select activity → start → work/evidence → finish/complete. Active state/timer/next action appears first. Compact upload with camera, file, previews, progress and sticky mobile CTA.

**Risk / preserve:** No change to shared writer, activity sync, draft/save/finish/complete, upload limits, MIME, R2 or attachments source. Never alter server permission decisions.

**Breakpoints:** 320/375/430 form and upload, 768/1024 content columns, 1280.

**Tests:** Start with activity, form persistence, pending/validation, camera/upload feedback, active action, keyboard; TypeScript.

### Phase 6 — Work logs: history and detail

**Files:** `src/features/work-logs/{work-log-history,work-log-filters,work-log-detail}.tsx`, tests; no read model change.

**UX:** Search/quick status visible, dates in progressive filters. Desktop table with relevant columns; mobile list items with date, customer, reference, technician, duration/status and detail CTA. Empty/loading and refresh/export hierarchy.

**Risk / preserve:** URL filter contract, pagination, source-neutral IDs and legacy read-only capabilities, export.

**Breakpoints:** 320/375/430 list, 768 hybrid, 1024/1280 table.

**Tests:** Filter URL, refresh, empty, pagination, shared numeric ID detail and export; visual density.

### Phase 7 — Dashboard

**Files:** `src/features/agenda/{agenda-page,agenda-view}.tsx`, `src/app/(app)/dashboard/page.tsx`, related tests.

**UX:** Prioritize today's and upcoming activities and accessible shortcuts, without decorative KPI cards or duplicate filters. Keep actionable status context.

**Risk / preserve:** Same authorized activity model and action capabilities; no new DB read or business metric.

**Breakpoints:** 320/375/430, 768, 1024/1280.

**Tests:** Empty/short/dense activities, permissions and primary action; visual.

### Phase 8 — Team

**Files:** `src/features/team/{team-workspace,managed-user-sheet,member-detail-navigation}.tsx`, tests.

**UX:** Dense people list with name, email, state, role, scope and availability. Mobile stacked rows; simplified user creation and contextual actions.

**Risk / preserve:** RBAC scope, role priority, anti-escalation and user mutations.

**Breakpoints:** 320/375/430 list/sheet, 768, 1024/1280.

**Tests:** Search/filter, capabilities, role/scope editor, responsive list and no overflow.

### Phase 9 — Settings

**Files:** `src/features/administration/administration-page.tsx`, tests.

**UX:** Clarify territories, customers and roles; compact catalog rows and contextual add/edit/delete. Keep dependency conflicts and confirmations legible.

**Risk / preserve:** Global admin guard, safe deletion rules, permission matrix and audit behavior.

**Breakpoints:** 320/375/430 section tabs, 768, 1024/1280.

**Tests:** Country/team/customer dialogs, conflict feedback, roles/matrix and navigation.

### Phase 10 — Auth and access pages

**Files:** `src/app/(auth)/{login,change-password,access-pending}/page.tsx`, `src/features/authentication/{login-form,change-password-form}.tsx`, tests.

**UX:** Consistent IMADA brand, shorter copy, password visibility, autofill, clear errors and reliable mobile keyboard flow.

**Risk / preserve:** Credentials and activation, rate limits, `mustChangePassword`, pending/suspended redirects.

**Breakpoints:** 320/375/430, 768, 1280.

**Tests:** Login error/activation, visibility toggle, change-password validation, pending state and keyboard.

### Phase 11 — Notifications

**Files:** `src/features/notifications/notification-inbox.tsx`, tests; `src/components/layout/app-shell.tsx` only if trigger placement needs it.

**UX:** Discrete badge, clear unread distinction, compact title/summary and relative timestamp; dropdown desktop and Drawer mobile. Loading/error/empty remain visible.

**Risk / preserve:** Server ownership, mark one/all, safe href, refresh cadence and event delivery.

**Breakpoints:** 320/375/430 Drawer, 768/1024/1280 dropdown.

**Tests:** Badge, read/read-all, navigation, empty/error, safe href and keyboard.

### Phase 12 — Responsive and accessibility sweep

**Files:** touched UI and `src/app/globals.css`; targeted tests where a behavior issue is found.

**UX:** Inspect both themes, touch areas, keyboard focus, modal traps, reduced motion, long text, empty/loading/error and dense data. Fix any page-level overflow or clipped CTA.

**Risk / preserve:** Avoid changes to server contract and layout behavior outside the visual defect.

**Breakpoints:** Every required width/height in both themes.

**Tests:** Keyboard journeys, accessibility roles/labels, viewport screenshots and `pnpm exec tsc --noEmit`.

### Phase 13 — Visual verification and final tests

**Files:** test fixtures/screenshots and this plan's evidence notes; only code files needed to resolve actual findings.

**UX:** Review every route at mobile/tablet/desktop, with sparse and dense data; record concrete PASS/FAIL evidence.

**Risk / preserve:** No production mutations. Use local/authorized E2E URL only; skip with explicit reason when unavailable.

**Breakpoints:** 320×568, 375×812, 430×932, 768×1024, 1024×768, 1280×800, 1440×900; light/dark.

**Tests:** Node 22 `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`, `git diff --check`; Playwright only with authorized `E2E_BASE_URL`. Summarize remaining limitations truthfully.

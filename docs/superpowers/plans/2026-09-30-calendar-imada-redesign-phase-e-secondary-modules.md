# Secondary Modules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Converge Dashboard, Team, Settings, Notifications and Auth to the approved shell and shared component language without adding features or changing authorization.

**Architecture:** Keep each route’s current Server Component model loader and Client Component interaction boundary. Migrate presentation to Phase A primitives and use the existing activity/work-log/notification view models. Notifications remain backed by `calendar_notifications`; Auth remains backed by the current authentication state and forms.

**Tech Stack:** Next.js App Router, React, TypeScript, Tailwind, ShadCN/Base UI, NextAuth integration already present, Vitest, Testing Library and browser QA.

**Spec:** `docs/superpowers/specs/2026-09-30-calendar-imada-complete-redesign-design.md`

## Global Constraints

- Preserve effective permission checks, scopes, ownership, role priority and access status.
- Preserve `calendar_notifications`, read/read-all actions, safe href resolution, refresh cadence and notification audience rules.
- Preserve current authentication redirects, `mustChangePassword`, pending/denied states, rate limits and secret handling.
- Preserve Administration and Team Server Actions, confirmation behavior and audit behavior.
- Dashboard is a summary, not a second Agenda; do not add a duplicate data query without evidence.
- Do not modify work-log lifecycle, schema, Prisma, email/PDF/outbox/R2 or `/e2e-action-probe`.
- No production mutation, commit, push or deploy.

## Review Focus

1. Dashboard must not reintroduce a second full Agenda or new navigation ambiguity; test Task E1.
2. Team/Settings actions must remain invisible/disabled according to effective permission, not role names; test Tasks E2/E3.
3. Notification inbox must query only the current user and preserve safe hrefs; test Task E4.
4. Auth error/pending/loading states must not reveal credentials or change redirects; test Task E5.
5. Notification refresh must not create aggressive polling or duplicate state with the server layout; test Task E4.

## Interfaces

- Consumes Phase A `AppShell`, `PageHeader`, `ResponsiveToolbar`, `FilterBar`, `ResponsiveDataView`, `ResponsiveSheet`, `FormSection`, `StickyFormActions`, states, badges and `UserAvatar`.
- Consumes existing route models, `NotificationInboxData`, `getNotificationInbox`, `markNotificationRead`, `markAllNotificationsRead`, `AuthFrame`, Team and Administration actions.
- Produces no new business API. It produces consistent secondary surfaces and controlled notification fixture hooks/tests only; no production event generation.

## Tasks

### Task E1: Make Dashboard a concise operational summary

**Files:**

- Create: none.
- Modify: `src/app/(app)/dashboard/page.tsx`, `src/features/agenda/agenda-page.tsx` if still reachable by a consumer, `src/features/agenda/agenda-view.tsx` only if a summary slot is shared, `src/app/(app)/dashboard/page.test.tsx`.
- Test: `src/app/(app)/dashboard/page.test.tsx`, `src/features/agenda/agenda-view.test.tsx` where shared behavior changes.

**Interfaces:**

- Consumes: current Dashboard redirect/compatibility behavior, Calendar Agenda model and Phase A PageHeader/summary primitives.
- Produces: summary semantics with today/upcoming/active context and `Abrir calendario`, without duplicate full Agenda filters.

- [ ] **Step 1: Write failing tests** for the dashboard route contract, activity context handoff and absence of duplicate full Agenda controls.
- [ ] **Step 2: Run tests and confirm current redirect/summary behavior against the approved IA.**
- [ ] **Step 3: Implement the smallest summary composition** using existing model data; if compatibility redirect is retained, test it explicitly rather than adding a new loader.
- [ ] **Step 4: Preserve permissions and activity detail links.**
- [ ] **Step 5: Run dashboard/agenda tests and TypeScript.**
- [ ] **Step 6: Browser QA** 390, 820, 1440 with 0, 1 and many activities.
- [ ] **Step 7: Suggested future commit:** `refactor: position dashboard as operational summary` (do not commit now).

### Task E2: Converge Team list and managed-user Sheet

**Files:**

- Create: none.
- Modify: `src/features/team/team-workspace.tsx`, `src/features/team/managed-user-sheet.tsx`, `src/features/team/team-workspace.test.tsx`, `src/features/team/managed-user-sheet.test.tsx`, `src/features/team/member-detail-navigation.tsx` only if navigation presentation requires it.
- Test: the listed Team tests.

**Interfaces:**

- Consumes: `TeamWorkspaceModel`, `ManagedUserFormModel`, effective permissions, Team Server Actions and Phase A data/form primitives.
- Produces: compact list/table, mobile stacked rows, one responsive create/edit flow and contextual menu with unchanged RBAC/scope behavior.

- [ ] **Step 1: Write failing tests** for mobile/desktop data views, search/status filters, action visibility from effective permissions, managed-user form fields and pending/error feedback.
- [ ] **Step 2: Run tests and confirm visual contract gaps.**
- [ ] **Step 3: Migrate list and form presentation** to `ResponsiveDataView`, `ResponsiveSheet`, `FormSection` and `StickyFormActions`; do not alter action payloads or role anti-escalation.
- [ ] **Step 4: Preserve avatar/name/email/status/role/scope/availability priority.**
- [ ] **Step 5: Run Team tests, TypeScript and lint.**
- [ ] **Step 6: Browser QA** 320, 430, 768, 1024, 1440 with 0/2/many users and restricted permissions.
- [ ] **Step 7: Suggested future commit:** `refactor: standardize responsive team management` (do not commit now).

### Task E3: Converge Settings administration tabs and catalog sheets

**Files:**

- Create: none.
- Modify: `src/features/administration/administration-page.tsx`, `src/features/administration/administration-page.test.tsx`, `src/app/(app)/settings/page.tsx` only if a tested state presentation needs it.
- Test: `src/features/administration/administration-page.test.tsx`, `src/app/actions/administration.test.ts` for behavior regressions.

**Interfaces:**

- Consumes: `AdministrationModel`, territory/customer/role actions, global admin guard and Phase A forms/states.
- Produces: hierarchical tab/list presentation with contextual create/edit/delete and one responsive Sheet contract.

- [ ] **Step 1: Write failing tests** for tab navigation, empty states, action visibility, deletion confirmation/conflict and mobile form footer.
- [ ] **Step 2: Run tests and identify only documented component/layout failures.**
- [ ] **Step 3: Replace redundant catalog Card wrappers with hierarchy/list sections** where separation is not semantic; keep the customer catalog’s meaningful grouping.
- [ ] **Step 4: Migrate sheets/forms to shared primitives** and preserve validation, audit, conflict handling and permission guard.
- [ ] **Step 5: Run administration/action tests, TypeScript and lint.**
- [ ] **Step 6: Browser QA** 320, 768, 1024, 1440 with empty/populated territories, customers, locations and roles.
- [ ] **Step 7: Suggested future commit:** `refactor: simplify administration catalog surfaces` (do not commit now).

### Task E4: Converge Notifications inbox and shell trigger

**Files:**

- Create: none.
- Modify: `src/features/notifications/notification-inbox.tsx`, `src/features/notifications/notification-inbox.test.tsx`, `src/components/layout/app-shell.tsx` only if trigger placement/ARIA requires it, `src/app/actions/notifications.test.ts` only for existing behavior gaps.
- Test: `src/features/notifications/notification-inbox.test.tsx`, `src/app/actions/notifications.test.ts`.

**Interfaces:**

- Consumes: `NotificationInboxData`, `getNotificationInbox`, `markNotificationRead`, `markAllNotificationsRead`, safe href helper, `calendar_notifications` layout data and Phase A shell/Drawer/Dropdown primitives.
- Produces: accessible badge/dropdown/Drawer with read/read-all, loading/error/empty, contextual href and restrained refresh strategy.

- [ ] **Step 1: Write failing tests** for current-user scope, unread count, one/all read, safe href, actor-neutral presentation, keyboard trigger and desktop/mobile surface selection.
- [ ] **Step 2: Run tests and confirm any missing state/permission behavior.**
- [ ] **Step 3: Evolve the existing inbox**; do not create a second notification store or table. Keep initial server data, refresh-on-open/focus and visible-tab count cadence only.
- [ ] **Step 4: Preserve action error handling and optimistic/refresh behavior without duplicating server state.**
- [ ] **Step 5: Run notification/action tests and TypeScript.**
- [ ] **Step 6: Browser QA** 320, 390, 768, 1280 with empty, unread, read, read-all, invalid href and loading/error fixtures. No production event generation.
- [ ] **Step 7: Suggested future commit:** `feat: polish accessible notification inbox` (do not commit now).

### Task E5: Converge AuthFrame, login, change-password and access-pending

**Files:**

- Create: none; `src/features/authentication/auth-frame.tsx` already exists in the baseline.
- Modify: `src/features/authentication/auth-frame.tsx`, `src/features/authentication/login-form.tsx`, `src/features/authentication/change-password-form.tsx`, `src/features/authentication/login-form.test.tsx`, `src/features/authentication/change-password-form.test.tsx`, `src/features/authentication/auth-pages.test.tsx`, `src/app/(auth)/login/page.tsx`, `src/app/(auth)/change-password/page.tsx`, `src/app/(auth)/access-pending/page.tsx` only for presentation.
- Test: listed authentication tests.

**Interfaces:**

- Consumes: current `getAuthenticationState`, redirects, `AuthFrame`, login/change-password actions and `SignOutButton`.
- Produces: shared compact IMADA auth presentation with label/error/loading/password visibility/focus behavior.

- [ ] **Step 1: Write failing tests** for redirect preservation, authentication error, pending state, password visibility, disabled submit and no secret rendered in copy.
- [ ] **Step 2: Run focused auth tests and confirm gaps.**
- [ ] **Step 3: Evolve only presentation**; preserve auth state, redirects, callbacks and secret handling.
- [ ] **Step 4: Run auth tests, TypeScript and lint.**
- [ ] **Step 5: Browser QA** 320, 430, 768, 1280 with keyboard/autofill simulation; do not change a real password.
- [ ] **Step 6: Suggested future commit:** `refactor: align responsive authentication surfaces` (do not commit now).

### Task E6: Phase E integration gate

**Files:**

- Create: none.
- Modify: only files owned by Tasks E1–E5 for verified defects.
- Test: Dashboard, Team, Administration, Notifications and Auth tests plus relevant action tests.

**Interfaces:**

- Consumes: Phase A shell/component contracts and Phase C/D contextual href models.
- Produces: approved secondary modules ready for Phase F matrix QA.

- [ ] **Step 1: Run** focused tests, `pnpm exec tsc --noEmit`, `pnpm lint` and `git diff --check`.
- [ ] **Step 2: Browser QA** all E-owned routes at 320, 768, 1024 and 1440, both themes.
- [ ] **Step 3: Verify** permission-restricted, loading, empty and error states.
- [ ] **Step 4: Confirm notifications used fixtures/tests only and no production events were generated.**
- [ ] **Step 5: Suggested future commit:** `test: verify secondary module convergence` (do not commit now).

## Phase E completion gate

The phase is accepted when Dashboard no longer competes with Calendar, Team/Settings retain permission-safe management, Notifications use the existing source with accessible read behavior, Auth is visually consistent, and no new product capability has been introduced.

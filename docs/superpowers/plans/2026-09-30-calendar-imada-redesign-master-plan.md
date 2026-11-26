# Calendar IMADA Complete Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the approved Calendar-first UI/UX redesign incrementally across the existing Calendar, Activity, Work Log, Team, Settings, Notifications and Auth surfaces without changing business contracts.

**Architecture:** Evolve the existing `AppShell` and `src/components/product/` primitives first, then migrate each feature to those contracts. Server Components continue loading authorized models, Client Components continue handling local interaction, and Server Actions/API remain the only mutation boundary. Desktop calendar keeps React Big Calendar; mobile/tablet use explicit list and selector presentations backed by the same activity model.

**Tech Stack:** Next.js App Router, React, TypeScript, Tailwind CSS, ShadCN/Base UI primitives, React Big Calendar, Vitest, Testing Library, browser QA, optional existing E2E tooling.

**Spec:** `docs/superpowers/specs/2026-09-30-calendar-imada-complete-redesign-design.md`

## Global Constraints

- Preserve the current Next.js Server Component/Client Component boundaries.
- Keep Server Actions/API as the only mutation boundary; never trust browser user IDs, ownership, status or permission claims.
- Preserve RBAC, scopes, ownership, activity lifecycle and current authorization behavior.
- Keep `work_logs` as the shared source of truth and `work_log_attachments` for shared attachments.
- Keep `calendar_notifications` as the in-app notification source of truth.
- Keep explicit work-log source discriminators; never infer source from ID format.
- Serialize MariaDB `BIGINT` IDs as strings before passing data to Client Components.
- Reuse `formatActivityStatus`, `formatWorkLogStatus`, `formatWorkLogIndicator`, date/time, duration and customer presentation helpers.
- Preserve email, PDF, export, R2, outbox, retry and attachment capability contracts.
- Preserve `/e2e-action-probe` and its guards; it is outside the product redesign.
- Do not add Prisma migrations, Laravel schema changes or data mutations for visual work.
- Preserve Fase 1B MariaDB pool baseline: centralized `connectionLimit=2`, `minimumIdle=0`, global HMR pool cache and existing Prisma/legacy/Control Horario adapters.
- Keep `IMADA — Control Horario` normalized to `IMADA` in presentation only.
- Treat 768–1151 px as tablet rail mode and 1152 px or wider as desktop sidebar mode.
- Keep the application usable after every phase; no big-bang rewrite.
- No production E2E, deploy, commit or push during plan execution unless separately authorized.

## Review Focus

1. A user without a permission must not see an enabled navigation or mutation action; owned by Phase A and every feature migration.
2. A linked work log with `status=null` must show `Registro disponible`, never `Registro en curso`; owned by Phases C and D.
3. Four or more overlapping calendar events must remain reachable without page overflow; owned by Phase B.
4. A mobile keyboard must not cover a sticky form action or the last field; owned by Phases A, C and D.
5. A MariaDB read failure after content was loaded must render a recoverable error and must not become an empty state; owned by Phase D and Phase F.

## Baseline classification

The current dirty worktree is the baseline carried into these plans. It contains Fase 1B and earlier UI/integration work, including:

- `src/lib/database/`, `src/lib/prisma.ts`, `src/lib/legacy-control-horario/reader.ts` and `src/lib/control-horario/connection.ts` pool lifecycle changes.
- `src/lib/presentation/formatters.ts` and related tests, including the `Registro disponible` behavior.
- shared work-log read model, activity deep links, notification inbox and existing responsive primitives.
- route, component and test changes already listed by `git status` before this planning phase.
- audit, QA, compact UI spec and compact UI plan documents already present.

These are **BASELINE / PREEXISTING**. The files created by this phase are **PLAN DOCUMENTATION** under `docs/superpowers/plans/` only. Implementers must not revert, restage, reformat or assume the baseline is in `HEAD`.

## Phase order and dependencies

| Phase | Scope | Depends on | Produces |
| --- | --- | --- | --- |
| A | Shell and shared primitives | Baseline | `ViewportMode`, stable responsive shell, shared UI contracts |
| B | Calendar workspace | A | Calendar mode/filter contracts, mobile/tablet/desktop calendar presentations |
| C | Activities and forms | A, B for contextual entry | detail header, activity CTA matrix, responsive form/deep link behavior |
| D | Work Logs | A, C for activity context | active/history/detail/attachments presentation with preserved lifecycle |
| E | Secondary modules | A; C/D for contextual notification links | Dashboard summary, Team, Settings, Notifications, Auth convergence |
| F | QA and polish | A–E | final matrix, consolidation, accessibility/theme/performance verification |

Each phase is independently reviewable. A phase may use an earlier phase’s produced interfaces, but it must not depend on an unfinished later phase. The application remains usable using the previous presentation until each consumer is migrated.

## Shared interfaces produced by Phase A

Phase A must establish these contracts before later plans consume them:

```ts
type ViewportMode = "mobile" | "tablet" | "desktop";

function useViewportMode(): ViewportMode;

type ResponsiveToolbarProps = {
  context?: ReactNode;
  controls?: ReactNode;
  meta?: ReactNode;
  label: string;
};

type MobileActionBarProps = {
  primary: ReactNode;
  secondary?: ReactNode;
  label?: string;
};
```

Exact prop additions must remain backward-compatible with existing `PageHeader`, `OperationalToolbar`, `FilterBar`, `ResponsiveSheet`, `FormActions`, `ResponsiveDataView`, `EmptyState`, `ErrorState`, `LoadingState`, `StatusBadge`, `PriorityBadge`, `FormSection` and `UserAvatar` consumers.

## Component migration order

For each shared primitive:

`existing primitive → compatible evolution → migrate consumers → focused tests → browser QA → remove obsolete variant only after all consumers migrate`.

Do not create a new component with the same conceptual responsibility while leaving the old one permanently active. New `DetailHeader`, `MetadataRow` and `MobileActionBar` files are allowed only because those contracts are not currently exported as standalone primitives.

## Phase task index

| Phase | Plan | Tasks |
| --- | --- | ---: |
| A | `2026-09-30-calendar-imada-redesign-phase-a-shell.md` | 8 |
| B | `2026-09-30-calendar-imada-redesign-phase-b-calendar.md` | 7 |
| C | `2026-09-30-calendar-imada-redesign-phase-c-activities.md` | 6 |
| D | `2026-09-30-calendar-imada-redesign-phase-d-work-logs.md` | 7 |
| E | `2026-09-30-calendar-imada-redesign-phase-e-secondary-modules.md` | 6 |
| F | `2026-09-30-calendar-imada-redesign-phase-f-qa-polish.md` | 6 |
| **Total** | 6 independent plans | **40 tasks** |

## Traceability matrix

| Spec area | Audit issue | Phase/task owner | Verification |
| --- | --- | --- | --- |
| Responsive shell | UX-002, UX-007 | A1 | browser 768/820/1023/1024/1152 |
| Loading/error contracts | UX-001, UX-003, UX-011 | A5, D6, F1 | state tests + browser retry/error |
| Activity/work-log indicator | UX-004 | C2, D4 | formatter/detail/work-log tests |
| Calendar-first IA | UX-005, UX-006 | B6, E1 | route/deep-link tests + browser navigation |
| Agenda filter hierarchy | UX-008 | B1, B2 | filter state tests + 320/390/430 QA |
| Activity form ergonomics | UX-009 | A4, C3, C4 | form tests + keyboard/sheet QA |
| Calendar responsive modes | UX-010 | B3, B4, B5 | mode tests + 390/820/1024/1440 QA |
| Presentation normalization | UX-012 | A5, B2, C1, D4, E1 | formatter and rendered copy tests |
| Notification inbox | UX-013 | E4, F4 | fixture/action tests + dropdown/Drawer QA |
| Component convergence | UX-014 | A2–A6, F5 | primitive tests + consumer inventory |
| Environment warning | UX-015 | D6, F3 | console/error QA; no UI workaround |
| Accessibility evidence | UX-016 | A7, F2 | keyboard/focus/axe-like checks and available hardware |

### P1 coverage

| P1 | Required owner | Required test | Required browser QA |
| --- | --- | --- | --- |
| UX-001 | A5 + F1 | `LoadingState`/route loading behavior | 320, 390, 768, 1024 |
| UX-002 | A1 | `AppShell` mode/aria contract | 1023, 1024, 1152 |
| UX-003 | D6 | error vs empty/read-model test | Work Logs mobile/tablet/desktop |
| UX-004 | C2 + D4 | status-null and CTA matrix | Activity detail + Work Log detail |
| UX-005 | B6 | Activities redirect/deep-link contract | Calendar list and route navigation |

No P1 is left as documentation-only; each has a phase, task, test and browser check.

## Global acceptance gates

Before moving to the next phase:

- focused Vitest/Testing Library tests for changed behavior pass;
- TypeScript passes for the affected tree;
- browser QA covers the phase’s assigned matrix and both themes where applicable;
- no new server action or API bypasses authorization;
- no visible raw enum, technical ID or `Control Horario` branding is introduced;
- no product data or schema mutation occurs;
- `git diff --check` passes;
- unresolved issues are recorded instead of silently deferred.

Final Phase F must run, with Node 22 if available and otherwise record the environment gap:

```bash
pnpm exec tsc --noEmit
pnpm lint
pnpm test -- --run
pnpm build
git diff --check
```

Existing E2E/browser tooling may be used when available. Do not add a second E2E framework solely for this redesign.

## What must not be implemented outside its phase

- Shell breakpoints, navigation and shared primitives: Phase A only.
- Calendar mode/layout/filter redesign: Phase B only.
- Activity detail/form/CTA changes: Phase C only.
- Work Log active/history/detail/attachment presentation: Phase D only.
- Dashboard, Team, Settings, Notifications and Auth convergence: Phase E only.
- Cross-route visual sweep, final component removal and matrix closure: Phase F only.
- Business lifecycle, RBAC, shared writer, attachment routing, notification audience, email/PDF/export and schema changes are out of scope for every phase.

## Suggested integration commits

Plans include small suggested commit messages for a future authorized implementation, but no commit is created during this planning phase. Suggested boundaries are one commit per accepted task or one reviewed phase squash, according to the selected execution method.

## Review handoff

Review the six phase plans together with the approved spec. Implementation must not begin until the plan set is approved and an execution method is selected.

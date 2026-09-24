# Calendar IMADA production E2E hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Validate a controlled, production Activity → shared `work_logs` journey end-to-end without emailing third parties, and correct the concrete integration, attachment, PDF, notification, and IMADA branding defects found along the way.

**Architecture:** Preserve `work_logs` / `work_log_attachments` as the shared Control Horario source of truth whenever `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=true`. Put E2E mail containment at the final outbox dispatch boundary, adapt shared work logs into a source-neutral presentation model, and keep all Calendar-only metadata in `calendar_*` tables. Production side effects occur only after preflight proves the deployed code has the safeguard, the authenticated test identity exists, and every test row carries `[E2E CALENDAR IMADA]`.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Prisma 7 + MariaDB, `mariadb`, Resend outbox, Cloudflare R2, `pdf-lib`, Vitest, Testing Library, Playwright where a runnable configuration exists.

**Spec:** `/Users/anyelobg/Downloads/E2E_COMPLETO_CALENDAR_IMADA.md`

## Global Constraints

- Work directly on `master`; do not create a worktree, commit, push, deploy, or alter production configuration without a distinct user authorization.
- Treat production Laravel tables as writable only for the one explicitly authorized E2E journey; never run Laravel DDL, destructive DML, or alter unrelated operating rows.
- The E2E journey may create exactly one marked activity, one marked shared `work_logs` row, linked attachments and Calendar metadata/audit/outbox rows; preserve them as evidence.
- During a real E2E run every effective recipient is exactly `it1@combilift.es`; `cc` and `bcc` must be empty.
- `E2E_EMAIL_RECIPIENT_OVERRIDE` and `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED` default to disabled, are server-only, and must be disabled after the run.
- With shared writes enabled, failures must never fall back to a new `calendar_work_logs` row.
- New shared attachments use `work_log_attachments`; historical `calendar_work_log_attachments` remains readable only.
- Use `public/imada-logo.jpg` through an absolute application URL and remove visible Combilift branding from IMADA emails and PDFs.
- Do not expose passwords, connection strings, tokens, R2 object keys, full email recipients beyond the permitted test address, or raw provider errors in source, logs, docs, or the final report.
- Preserve unrelated working-tree changes; no destructive restoration commands.

## Review Focus

- An override applied only when enqueueing but not at dispatch can still leak a retry to real administrators; test the final `sendEmail` boundary.
- A numeric shared work-log ID must never be treated as a CUID Calendar record in attachments, PDF, notifications, history, or export.
- An active journey failure after the legacy insert must not create duplicate `work_logs` or leave a false activity state/link.
- R2 attachment metadata must be written to `work_log_attachments` for shared rows and capability URLs must mint a fresh signed R2 URL without public access.
- PDF/email rendering must use the same `work_logs.id`, time zone, attachments, and recipient-safe outbox payload rather than silently falling back to Calendar transition data.

---

## File map

| File | Responsibility |
| --- | --- |
| `src/lib/env.ts`, `.env.example` | Server-only feature-flag and recipient override validation. |
| `src/lib/notifications/recipients.ts`, `dispatcher.ts`, `work-log-notifications.ts` | Recipient containment, neutral work-log notification payloads, outbox dispatch. |
| `src/lib/email/templates/base-email.ts`, `work-log-email.ts`, `activity-email.ts`, `account-email.ts` | Centralized IMADA email branding and accessible attachment gallery. |
| `src/lib/work-logs/shared-view-model.ts` | Source-neutral conversion of Calendar and Control Horario rows for UI/PDF/export/email. |
| `src/lib/control-horario/*` | Parameterized shared-schema read/write, identity/customer resolution, writer and schema guards. |
| `src/lib/work-logs/pdf.ts` | Branded, paginated PDF with image gallery and link annotations for non-images. |
| `src/app/actions/work-logs.ts` | Start/save/finish/complete orchestration using the shared writer strategy. |
| `src/app/api/work-logs/**`, `src/app/api/email/work-logs/**` | Authorized shared attachment presign/download/capability routes. |
| `src/lib/work-logs/read-model.ts`, export route | Combined shared/transitional history and source-neutral export. |
| `src/features/work-logs/**` | Work-log UI error states, history, active shared journey presentation and accessible attachments. |
| `src/app/(auth)/login/**`, `src/lib/auth.ts` | Read-only testability check for the `it1` account; no credential creation without separate authorization. |
| `docs/e2e-calendar-imada-validation.md` | Evidence: rows, message IDs, PASS/FAIL results, disabled flags, and blockers. |

## Task 1: Establish safe E2E preflight and recipient containment

**Files:**
- Modify: `src/lib/env.ts`
- Modify: `.env.example`
- Modify: `src/lib/notifications/recipients.ts`
- Modify: `src/lib/notifications/dispatcher.ts`
- Test: `src/lib/notifications/recipients.test.ts`
- Test: `src/lib/notifications/dispatcher.test.ts`

**Interfaces:**
- Produces `getE2eEmailRecipientOverride(): string | null` and `resolveEffectiveEmailRecipients({ to, cc })`.
- `dispatcher` consumes effective recipients immediately before `sendEmail`.

- [ ] Write tests proving disabled configuration preserves normal recipients and enabled configuration changes every dispatched mail to `{ to: ["it1@combilift.es"], cc: [] }`.
- [ ] Run the new tests; expected result before implementation: failing import/assertion for the new recipient resolver.
- [ ] Add a server-only optional `E2E_EMAIL_RECIPIENT_OVERRIDE` that accepts exactly one email, defaults to absent, never crosses a client boundary, and is documented as temporary.
- [ ] Apply the override at the dispatcher boundary, retain only safe original-recipient metadata if already present, and ensure retries also use the override.
- [ ] Run recipient and dispatcher tests; expected result: all selected tests pass.
- [ ] Record the disabled-by-default flag and no-send preflight result in the E2E evidence document.

## Task 2: Centralize IMADA email branding and prove absolute URLs

**Files:**
- Create: `src/lib/brand/imada.ts`
- Modify: `src/lib/email/templates/base-email.ts`
- Modify: `src/lib/email/templates/activity-email.ts`
- Modify: `src/lib/email/templates/account-email.ts`
- Modify: `src/lib/email/templates/work-log-email.ts`
- Test: `src/lib/email/templates/email-templates.test.ts`
- Test: `src/lib/email/templates/work-log-email.test.ts`

**Interfaces:**
- Produces `IMADA_BRAND` with `name`, `logoPath`, `logoAlt`, `footerText`, and `absoluteLogoUrl(appUrl)`.
- Email templates consume the brand instead of a Cloudinary/Combilift fallback.

- [ ] Add failing template tests that require an absolute `${appUrl}/imada-logo.jpg`, `alt="IMADA"`, IMADA footer text, and no visible `Combilift` / `COMBILIFT` in IMADA template HTML.
- [ ] Run the selected tests; expected result before implementation: branding assertions fail against the existing base template.
- [ ] Implement the centralized brand helper and migrate every active Calendar email template to it while retaining the technical sender configuration.
- [ ] Run template tests; expected result: all selected tests pass.
- [ ] Perform a repository search for visible Combilift branding in rendered IMADA templates and list any intentional non-template references separately in evidence.

## Task 3: Make shared work logs first-class notification, PDF, and read-model inputs

**Files:**
- Create: `src/lib/work-logs/shared-view-model.ts`
- Modify: `src/lib/notifications/types.ts`
- Modify: `src/lib/notifications/work-log-notifications.ts`
- Modify: `src/lib/notifications/dispatcher.ts`
- Modify: `src/lib/work-logs/pdf.ts`
- Test: `src/lib/work-logs/shared-view-model.test.ts`
- Test: `src/lib/notifications/work-log-notifications.test.ts`
- Test: `src/lib/work-logs/pdf.test.ts`

**Interfaces:**
- Produces `WorkLogNotificationView` and `toWorkLogPresentation()` for both CUID Calendar rows and numeric Control Horario rows.
- `queueWorkLogNotification` accepts source-neutral work-log data, never requires a `calendar_work_logs` row for a numeric shared ID.

- [ ] Add failing tests for a numeric shared row that produce a completed email payload and a completed PDF without querying `prisma.workLog`.
- [ ] Run the tests; expected result before implementation: missing adapter or Calendar-only lookup failure.
- [ ] Implement a narrow source-neutral view model with string serialization for `bigint` IDs and explicit `source` / attachment reference types.
- [ ] Refactor dispatcher PDF construction and notification enqueueing to consume the new view model; keep Calendar-transition behavior intact.
- [ ] Enhance the PDF header, summary, work description, MIME-labelled attachment gallery, image rendering, URI annotations, page breaks, and IMADA branding without filesystem-only dependencies.
- [ ] Run selected tests; expected result: all pass and PDF bytes contain the expected metadata/annotations.

## Task 4: Complete shared-work-log attachments without a Calendar fallback

**Files:**
- Modify: `src/lib/control-horario/types.ts`
- Modify: `src/lib/control-horario/work-log-writer.ts`
- Modify: `src/app/api/work-logs/attachments/presign/route.ts`
- Modify: `src/app/api/work-logs/[workLogId]/attachments/[attachmentId]/route.ts`
- Modify: `src/app/api/email/work-logs/[workLogId]/attachments/[attachmentId]/route.ts`
- Modify: `src/lib/storage/email-attachment-capability.ts`
- Test: `src/app/api/work-logs/attachments/presign/route.test.ts`
- Test: `src/lib/control-horario/work-log-writer.test.ts`
- Test: `src/lib/storage/email-attachment-capability.test.ts`

**Interfaces:**
- Produces `createControlHorarioWorkLogAttachment()` only after the confirmed production schema fields are modeled.
- Supports numeric `workLogId` in authorized user and email capability routes.

- [ ] Inspect the real `work_log_attachments` schema read-only and record only column names/types required for the writer.
- [ ] Add failing tests: shared numeric IDs write metadata through the Control Horario adapter; CUID rows retain current Calendar attachment path; expired/invalid capabilities fail without R2 calls.
- [ ] Run tests; expected result before implementation: shared ID validation rejects numeric IDs / Calendar-only Prisma lookup is attempted.
- [ ] Implement parameterized writer operations and route branching after server-side identity/ownership/link resolution; no input controls legacy user ID or R2 object key.
- [ ] Preserve five-file, 100 MB and allowed MIME policy. Use JPEG/PNG and video fixtures only; do not widen accepted document formats without a product decision.
- [ ] Implement source-neutral download/capability lookup and retain fresh R2 signing on every authorized click.
- [ ] Run targeted tests; expected result: selected tests pass and prove no `calendar_work_log_attachments` write for a shared ID.

## Task 5: Finish shared start/save/finish/complete orchestration and concurrency behavior

**Files:**
- Modify: `src/app/actions/work-logs.ts`
- Modify: `src/lib/control-horario/work-log-writer.ts`
- Modify: `src/lib/control-horario/work-log-mapper.ts`
- Modify: `src/lib/work-logs/read-model.ts`
- Test: `src/app/actions/work-logs.test.ts`
- Test: `src/lib/control-horario/work-log-writer.test.ts`
- Test: `src/lib/work-logs/read-model.test.ts`

**Interfaces:**
- Consumes shared view model and attachment writer from Tasks 3–4.
- Produces a uniform action result with a numeric shared work-log ID serialized as a string.

- [ ] Add failing action tests proving: shared flag chooses the Control Horario writer; missing schema/mapping/identity fails explicitly; shared save queues a draft once; finish updates the same row; complete queues completed notification and syncs the linked activity; no shared path calls `prisma.workLog.create`.
- [ ] Run tests; expected result before implementation: missing notification or unsupported attachment behavior fails.
- [ ] Implement server-side ownership resolution, schema guard, one transaction/executor boundary where the confirmed connection supports it, audit logging, activity synchronization, and explicit duplicate active-key handling.
- [ ] Reject shared cancellation until the legacy contract explicitly supports it; do not invent a legacy cancelled value.
- [ ] Extend the active-work-log read model to load the linked numeric shared row, so the normal UI can save, finish and complete it.
- [ ] Run selected tests; expected result: selected tests pass including double-start/concurrent duplicate-key conversion to `CONFLICT`.

## Task 6: Complete history, export, and user-facing shared error paths

**Files:**
- Modify: `src/lib/work-logs/read-model.ts`
- Modify: `src/app/api/work-logs/export/route.ts`
- Modify: `src/lib/work-logs/export.ts`
- Modify: `src/features/work-logs/work-log-history.tsx`
- Modify: `src/features/work-logs/work-log-detail.tsx`
- Modify: `src/features/work-logs/work-log-page.tsx`
- Test: `src/lib/work-logs/read-model.test.ts`
- Test: `src/lib/work-logs/export.test.ts`
- Test: `src/features/work-logs/work-log-history.test.tsx`

**Interfaces:**
- Consumes `WorkLogPresentation` regardless of data source.
- Produces combined, deduplicated source-labelled history and export rows.

- [ ] Add failing tests for a bridge-linked `work_logs.id` plus an old Calendar transition row: both display once, filters/sort/export preserve values, and shared rows are read-only except for current owner lifecycle actions.
- [ ] Run tests; expected result before implementation: shared active rows or exports are omitted / duplicate.
- [ ] Implement single combined query/read model, source badges, detail-safe error copy, and accessible loading/empty states using existing shadcn components.
- [ ] Run tests; expected result: selected tests pass.

## Task 7: Harden and document the E2E-only production procedure

**Files:**
- Modify: `.env.example`
- Modify: `.ai/API_GUIDE.md`
- Modify: `.ai/ARCHITECTURE.md`
- Modify: `.ai/DATABASE.md`
- Create: `docs/e2e-calendar-imada-validation.md`
- Test: `src/app/api/jobs/notifications/route.test.ts`

**Interfaces:**
- Documents operational inputs: `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED`, `E2E_EMAIL_RECIPIENT_OVERRIDE`, notification job secret, and validated rollback order.

- [ ] Add a failing route/dispatcher test that confirms an unauthorized notification job cannot send pending email.
- [ ] Run it; expected result: assertion exposes any authorization gap.
- [ ] Document an explicit, reversible runbook: capture baseline IDs/counts; enable both temporary server-only flags in the deployed environment; run one marked flow; process only specific E2E outbox IDs; verify; disable both flags; re-read all records.
- [ ] Create the evidence template with rows for IDs, queries, receiver, PDF/artifacts, PASS/FAIL and blockers; never put credentials/tokens/object keys into it.
- [ ] Run documentation and relevant notification tests; expected result: selected tests pass.

## Task 8: Controlled production execution (only after runtime safeguards and session preflight)

**Files:**
- Modify: `docs/e2e-calendar-imada-validation.md`
- Test: focused commands from Tasks 1–7

**Interfaces:**
- Requires the deployed revision to include Tasks 1–7, an authenticated `it1` session or separately authorized credential setup, and temporary production flags set through an approved deployment/configuration path.

- [ ] Read production state with `SELECT` only: validate the `it1` Calendar credential/access state, user/identity/customer/location mapping, no active shared journey for the test identity, and baseline counts for marked E2E rows.
- [ ] If the deployed revision lacks the recipient override or the `it1` account cannot authenticate, stop outbound/browser E2E; document `BLOCKED` and continue only read-only and local verification. Do not send normal business email to test the override.
- [ ] After preflight passes, create one activity and one `work_logs` journey marked `[E2E CALENDAR IMADA]`, then execute start → save draft → attach synthetic JPEG and optionally video → finish → complete through the authenticated application flow.
- [ ] Query evidence read-only after each transition: same legacy row, correct `active_key`, states/timestamps/duration, exactly one Calendar bridge, no corresponding new `calendar_work_logs`, attachment metadata only in `work_log_attachments`, activity status and audit events.
- [ ] Dispatch only the resulting E2E outbox IDs and verify `toRecipients=["it1@combilift.es"]`, empty cc, dedupe stability across retry, provider result, PDF attachment and capability URLs. Inspect inbox/provider UI only if a permitted connector/session is available.
- [ ] Check history, detail, export, `/calendar`, `/dashboard`, `/activities/[activityId]`, responsive desktop/mobile rendering and keyboard paths. Capture only non-sensitive evidence.
- [ ] Disable both temporary flags immediately, reread their effective deployment configuration when possible, and append all created/updated IDs plus PASS/FAIL to the evidence document.

## Task 9: Whole-project verification and review

**Files:**
- Modify: `docs/e2e-calendar-imada-validation.md`

- [ ] Run focused tests for shared adapters, action lifecycle, attachment routes, notifications, templates, PDF, read model/history/export and E2E flag containment.
- [ ] Run `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`, and `git diff --check` using Node 22 when available; record real counts and distinguish baseline failures from regressions.
- [ ] Run Playwright only if the configured suite/files exist and can run against an authenticated safe environment; otherwise mark it `SKIPPED — no runnable versioned E2E configuration` rather than asserting browser coverage.
- [ ] Perform a focused review of the working diff for recipient leaks, non-parameterized SQL, source confusion, accidental Laravel DDL/DML, IDOR, and secret disclosure; log unresolved findings in evidence.

## Spec coverage self-review

- Mail safety, branding and all active templates: Tasks 1–2 and 8.
- Shared work-log lifecycle, one source of truth and links: Tasks 3–5 and 8.
- R2 attachments, PDF, capability URLs and email handling: Tasks 3–4 and 8.
- Combined history, export, UI and responsive validation: Task 6 and 8.
- Outbox locking/dedupe, runbook, rollback and documentation: Tasks 1, 7 and 8.
- Automated verification and evidence with honest skipped/blocked states: Task 9.

## Rulings captured before execution

- Attachment test fixtures use JPEG and optional video only. The present allowed-MIME contract excludes PDF/documents; widening it is a product decision outside this E2E hardening plan. Cost if wrong: a requested non-image attachment scenario remains unvalidated until format policy is explicitly expanded.
- A production email cannot be sent until the deployed runtime contains the recipient override. Local source changes do not protect the currently deployed app. Cost if wrong: no real provider delivery evidence until an authorized deployment/configuration step occurs, but no third party is exposed.
- Browser login requires a real authorized `it1` credential/session. Do not invent/reset production credentials or use a legacy password without an explicit instruction. Cost if wrong: UI-only E2E may be blocked while server-side controlled checks remain available.

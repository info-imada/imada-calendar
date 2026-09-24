# Integración de escrituras compartidas Control Horario Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dirigir las nuevas jornadas Calendar a `work_logs` bajo un feature flag, conservando las tablas `calendar_*` para su metadato y su histórico transitorio.

**Architecture:** La UI y las Server Actions consumen una estrategia de escritor seleccionada solo en el servidor. El adaptador Control Horario ejecuta SQL parametrizado y valida el contrato real antes de escribir; Prisma mantiene exclusivamente las entidades Calendar y la tabla puente actividad→`work_logs`. Mientras el flag está apagado, el escritor actual queda aislado para desarrollo y transición; cuando está encendido, no hay fallback a `calendar_work_logs`.

**Tech Stack:** Next.js App Router, TypeScript estricto, Prisma 7/MySQL, `mariadb`, Zod, Vitest y shadcn/ui existente.

**Spec:** Solicitud aprobada del 2026-09-24: “IMPLEMENTACIÓN CALENDAR ↔ CONTROL HORARIO”.

## Global Constraints

- Trabajar directamente en `master`, sin commits ni push, por instrucción explícita.
- Producción es intocable: sin deploy, DDL, DML ni migraciones allí.
- Las tablas Laravel son de lectura/escritura de datos únicamente a través del adaptador; Prisma no las gobierna ni las migra.
- Las migraciones solo pueden crear/alterar aditivamente tablas `calendar_*`.
- La base local no contiene el esquema Laravel: no recrearlo ni simularlo con DDL.
- Con `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=true`, un fallo de schema, identidad, mapeo o transacción debe fallar explícitamente y nunca crear `calendar_work_logs`.
- El estado `CANCELLED` compartido queda rechazado hasta confirmar el contrato Laravel real.

## Review Focus

- Un feature flag activo con esquema Laravel ausente no deja una jornada paralela.
- Un CUID Calendar nunca se utiliza como `work_logs.user_id`.
- Un cliente o ubicación sin `legacySource=control_horario` y `legacyId` válido bloquea la escritura compartida.
- Identificadores bigint se convierten en cadenas solo en view models, nunca en SQL interpolado.
- El histórico mezcla `work_logs` y `calendar_work_logs` sin duplicar ni conceder acciones sobre registros no propios.

### Task 1: Configuración, contratos y guardas del adaptador

**Files:**
- Create: `src/lib/control-horario/{types,errors,connection,schema-guard,work-log-mapper}.ts`
- Create: `src/lib/control-horario/*.test.ts`
- Modify: `src/lib/env.ts`, `.env.example`

- [ ] Escribir pruebas RED para flag, SQL de solo lectura, contrato de esquema, mapeo de estados y `activeKey`.
- [ ] Implementar flag server-only y adaptador tipado con consultas parametrizadas.
- [ ] Verificar pruebas focalizadas.

### Task 2: Identidad y mapeos Calendar → Control Horario

**Files:**
- Create: `src/lib/control-horario/{identity-resolver,customer-resolver}.ts`
- Create: pruebas de resolutores

- [ ] Escribir pruebas RED para identidad, usuario legacy ausente y clientes/ubicaciones no vinculados.
- [ ] Resolver solo desde `calendar_legacy_identities` y los `legacySource`/`legacyId` existentes.
- [ ] Verificar pruebas focalizadas.

### Task 3: Metadato puente Calendar y migración aditiva

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations-mysql/<timestamp>_add_control_horario_work_log_links/migration.sql`
- Test: contrato Prisma/modelos

- [ ] Escribir prueba RED del vínculo único actividad→bigint legacy.
- [ ] Añadir relación y tabla `calendar_control_horario_work_log_links`, sin FK a Laravel.
- [ ] Generar solo la migración Calendar, revisar SQL y ejecutar generación Prisma.

### Task 4: Writer transaccional y estrategia de ciclo de vida

**Files:**
- Create: `src/lib/control-horario/work-log-writer.ts`
- Create: `src/lib/work-logs/writer-strategy.ts`
- Modify: `src/app/actions/work-logs.ts`, validaciones/tipos relacionados
- Test: writer, estrategia y Server Actions

- [ ] Escribir pruebas RED de selección del escritor, identidad/mapeos requeridos, conflictos de jornada activa y ausencia de fallback.
- [ ] Implementar SQL parametrizado dentro de la transacción de base compartida; validar contrato antes de emitir mutaciones.
- [ ] Implementar inicio, guardado, finalización y completado; rechazar cancelación compartida explícitamente.
- [ ] Verificar acciones focalizadas.

### Task 5: Lectura neutral, historial y capacidades

**Files:**
- Modify: `src/lib/legacy-control-horario/reader.ts`, `src/lib/work-logs/read-model.ts`, export/PDF/notificaciones relacionados
- Create: view model neutral y pruebas

- [ ] Escribir pruebas RED para fuente compartida, histórico Calendar transitorio y ausencia de duplicados.
- [ ] Normalizar a un `WorkLogViewModel`, conservando capacidades por origen y serializando bigint de forma segura.
- [ ] Verificar historial, exportación y detalle focalizados.

### Task 6: Adjuntos, errores y UI segura

**Files:**
- Modify: rutas/actions de adjuntos, `src/features/work-logs/*`, mensajes
- Test: componentes y acciones afectadas

- [ ] Escribir pruebas RED para evitar metadato Calendar cuando el flag compartido está activo y el contrato de adjuntos no está confirmado.
- [ ] Mostrar errores administrativos sin filtrar SQL; mantener componentes shadcn existentes y acciones deshabilitadas según capacidades.
- [ ] Verificar accesibilidad y pruebas focalizadas.

### Task 7: Integración condicionada, documentación y verificación

**Files:**
- Create: pruebas de integración condicionadas por `CONTROL_HORARIO_TEST_DATABASE_URL`
- Modify: `.ai/{ARCHITECTURE,DATABASE,API_GUIDE,BUSINESS_RULES,MODULES}.md`, `docs/registro-de-tarea-activity-sync.md`, `.env.example`

- [ ] Añadir pruebas explícitamente `SKIPPED` si la DB Control Horario no está disponible.
- [ ] Documentar flag, rollback, contrato, mapeos y pendientes de DDL real.
- [ ] Ejecutar typecheck, lint, tests, build y `git diff --check`; revisar el diff completo.

# Plan focalizado: identidad y persistencia de Registro de Tarea

## Objetivo

Preparar la sustitución progresiva de Control Horario mediante cambios locales pequeños, sin leer ni alterar la base configurada, sin migraciones y sin tocar producción. La auditoría y el contexto maestro son el punto de partida; el código actual prevalece cuando difiere de ellos.

## Evidencia inicial

- NextAuth autentica con `calendar_users` y `calendar_user_credentials`; `src/app/actions/legacy-activation.ts` verifica una vez la contraseña obtenida mediante el adaptador legacy y después crea una credencial bcrypt propia de Calendar.
- `normalizeLegacyPasswordHash` solo adapta el prefijo PHP bcrypt `$2y$` a `$2b$`. El código no demuestra qué algoritmo/configuración usa la instalación real.
- La activación busca la identidad por email y el reader usa `LIMIT 1`, por lo que un email duplicado puede elegir una cuenta sin detectar ambigüedad.
- La selección de writer para save/finish/complete depende hoy del flag y de que el ID sea numérico; la consulta del bridge sí es server-side, pero al apagar el flag una fila compartida puede tomar la ruta Calendar equivocada.
- Con el flag desactivado, el inicio consulta únicamente `calendar_work_logs`; una jornada Laravel activa sin bridge no se detecta.
- Las actividades se guardan en Calendar; el historial lee `work_logs` por identidad legacy y Calendar por sus modelos, conservando IDs y fuentes diferenciadas.

## Límites

- No conectar a MySQL/MariaDB ni inferir que `.env` apunta a desarrollo.
- No DDL, migraciones, seeds, DML, cambios de secretos/contraseñas, despliegue, commit o push.
- No inventar compatibilidad de hashes ni modificar el contrato Laravel sin verificarlo.
- Conservar el diff previo del usuario y trabajar solo sobre adiciones puntuales.

## Tareas

### 1. Rechazar activaciones ambiguas y no elevar roles automáticamente

- Archivos: `src/lib/legacy-control-horario/reader.ts`, `src/lib/legacy-control-horario/reader.test.ts`, `src/app/actions/legacy-activation.ts`.
- Cambio: limitar la búsqueda a dos filas y fallar de forma cerrada si el email devuelve más de una identidad; responder con el mismo error genérico de credenciales. Registrar `ADMIN` como rol solicitado, pero no asignar privilegio global al activar una identidad legacy.
- Motivo: no asociar ni conceder acceso a un `users.id` arbitrario.
- Riesgo: usuarios con emails duplicados necesitarán resolución administrativa explícita; administradores legacy necesitarán asignación explícita de rol/scope Calendar.
- Pruebas: cero/una/más de una coincidencia; no revelar la ambigüedad desde la acción; rol legacy admin sin elevación.

### 2. Resolver mutaciones por bridge, no por estado del rollout

- Archivos: `src/lib/control-horario/connection.ts` y `connection.test.ts` (nuevo si no existe), `src/app/actions/work-logs.ts`, `src/app/actions/work-logs.test.ts`.
- Cambio: conservar la exigencia del flag para crear nuevas filas compartidas; añadir una comprobación de compatibilidad transaccional para mutar una fila shared ya enlazada aunque el flag esté apagado. Cualquier ID numérico se resuelve mediante `calendar_control_horario_work_log_links` y ownership server-side; si no hay bridge, falla sin fallback.
- Motivo: apagar el rollout debe detener altas, no romper jornadas compartidas existentes.
- Riesgo: si las URL apuntan a esquemas distintos, la operación sigue bloqueada antes del SQL.
- Pruebas: shared ID con flag true/false usa bridge y writer shared; sin bridge no muta Calendar; CUID sigue en Calendar.

### 3. Detectar jornada Laravel activa en el flujo transitorio

- Archivos: `src/lib/control-horario/work-log-writer.ts` (lector transaccional mínimo), `src/app/actions/work-logs.ts`, `src/app/actions/work-logs.test.ts`.
- Cambio: para usuario con identidad Control Horario, consultar `work_logs` dentro de la transacción antes de permitir el writer Calendar; si existe fila con `active_key IS NOT NULL`, devolver conflicto. Errores de esquema/conexión fallan cerrados y no crean `calendar_work_logs`.
- Motivo: evitar iniciar una jornada Calendar paralela cuando ya existe una jornada external no enlazada.
- Riesgo residual: mientras el flag esté apagado, una creación concurrente desde PHP entre la consulta y el insert Calendar no comparte una restricción única; no se afirma atomicidad cross-app. La garantía total requiere dirigir esas altas a `work_logs`.
- Pruebas: jornada activa bloquea sin insert; sin identidad conserva el writer Calendar; query parametrizada; error del reader no cae a Calendar.

### 4. Corregir documentación de autenticación y convivencia

- Archivos: los dos informes `docs/superpowers/audits/2026-10-29-calendar-imada-*`.
- Cambio: añadir evidencia de activación one-time, credencial duplicada, mapeo de rol legacy y los fixes de esta ejecución; registrar como no verificados el hash/configuración real y los usuarios duplicados/inactivos de la base.
- Pruebas: revisión de enlaces/rutas contra el checkout, `git diff --check`.

## Fuera de alcance / requiere verificación posterior

- Autenticar directamente contra hashes Laravel en cada login o sincronizar cambios de contraseña requiere confirmar algoritmos, formato, semántica de reset y contrato real; no se cambiará en esta ejecución.
- Conceder ADMIN por el rol legacy `admin` necesita validación de la semántica RBAC real y muestreo controlado de cuentas; se conserva el comportamiento existente.
- La consulta de active key puede detectar filas existentes pero no serializa una creación concurrente desde PHP mientras el flag está apagado.
- Verificar usuarios históricos, estado de acceso, esquemas, índices, enlaces, historial y adjuntos requiere una base de desarrollo representativa; no se usarán credenciales locales para acceder.

## Verificación

Ejecutar únicamente Vitest focalizado sobre los mocks del reader, resolver y actions; después TypeScript focalizado/global si no implica acceso a DB, y `git diff --check`. No ejecutar build/migraciones/scripts que puedan contactar una base. Reportar Node presente y cualquier validación omitida.

## Estado de ejecución

- [x] Rechazo fail-closed de emails legacy ambiguos.
- [x] Rol legacy `admin` se conserva como solicitud sin crear `ADMIN` global durante la activación.
- [x] Mutaciones shared de save/finish/complete siguen el bridge con el flag de altas apagado.
- [x] IDs numéricos sin bridge no caen al writer Calendar.
- [x] Start transitorio bloquea una identidad con fila shared activa y falla cerrado si la consulta no puede completarse.
- [x] Actualización del informe y del contexto maestro.
- [x] Vitest focalizado: 44/44.
- [x] Vitest completo: 406 passed, 3 skipped.
- [x] TypeScript, lint y `git diff --check`.
- [ ] Validación en esquema Control Horario aislado, hash real, concurrencia entre aplicaciones y lectura desde PHP: pendiente de entorno/contrato; no ejecutado.
- [ ] Build: no ejecutado en esta tarea.

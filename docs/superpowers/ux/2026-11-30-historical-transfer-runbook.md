# Transferencia histórica de Control Horario a IMADA

## Autorización y responsables

El responsable de Control Horario retira acceso y sesiones. El responsable de IMADA comprueba roles y configura el acceso nuevo. Un revisor distinto valida identidad, respaldo y digest del manifiesto. La ejecución real sigue pendiente de autorización expresa.

## Inventario y diagnóstico de solo lectura

Usar una conexión de diagnóstico de solo lectura. Conservar el resultado en un expediente privado. Seleccionar únicamente cuentas del lote autorizado. Ejecutar con parámetros enlazados y revisar juntos los identificadores, la autoridad, la coincidencia de correos y el acceso histórico. Evitar exportar credenciales o tokens.

```sql
SELECT c.id AS calendar_id, c.credentialAuthority, c.accessStatus,
       li.legacyUserId, u.is_active,
       (LOWER(c.email) = LOWER(li.legacyEmail)
          AND LOWER(c.email) = LOWER(u.email)) AS identity_matches,
       (SELECT COUNT(*) FROM calendar_user_role_assignments r WHERE r.userId = c.id) AS role_count
FROM calendar_users c
JOIN calendar_legacy_identities li ON li.userId = c.id AND li.source = 'control_horario'
LEFT JOIN users u ON u.id = CAST(li.legacyUserId AS UNSIGNED)
WHERE c.id = ?;

SELECT id, status, started_at, ended_at
FROM work_logs
WHERE user_id = ?
  AND (active_key IS NOT NULL OR status IN ('in_progress', 'completion_pending'));

SELECT id, status, startedAt, endedAt
FROM calendar_work_logs
WHERE userId = ?
  AND (activeKey IS NOT NULL OR status IN ('IN_PROGRESS', 'COMPLETION_PENDING'));

SELECT COUNT(*) AS archived_journeys
FROM work_logs WHERE user_id = ?;

SELECT COUNT(*) AS archived_evidence
FROM work_log_attachments a JOIN work_logs j ON j.id = a.work_log_id
WHERE j.user_id = ?;
```

## Respaldo y secuencia

1. Verificar migraciones aditivas, ubicación del archivo histórico, conectividad y proveedor de recuperación en el entorno destino. Confirmar que las escrituras compartidas sigan desactivadas.
2. Tomar un respaldo cifrado y consistente de las tablas afectadas, referencias a evidencia privada y configuración pertinente de PHP. Registrar posición de recuperación, hora y versión. Restaurar y comprobar una copia aislada antes de aprobar el corte.
3. Confirmar una identidad única, vínculo existente, asignación vigente y cero jornadas pendientes en ambos sistemas. Detener el lote si la identidad no coincide o falta verificación.
4. Coordinar con PHP el cierre normal de cualquier jornada desde su aplicación, la retirada de acceso y la revocación efectiva de sesiones. Comprobar de nuevo que PHP rechace el acceso y que el estado persistido refleje la retirada.
5. Construir un manifiesto por cuenta con `schema`, `userId`, `expectedEmail`, `legacyUserId`, `retirementReference`, `operator` y `reviewer`. Usar directorio privado. Calcular SHA-256 sobre los bytes exactos. Revisar el destino y el digest por separado.
6. Ejecutar la validación sin `--apply`. La herramienta comprueba digest, esquema y separación de operadores. La verificación real de identidad, inactividad y ausencia de una jornada histórica ocurre dentro de la transacción de aplicación.
7. Tras autorización expresa, usar `--apply` junto con `CALENDAR_TRANSFER_APPLY=YES` y la conexión preaprobada `CALENDAR_TRANSFER_DATABASE_URL`. La transacción revalida las condiciones, cambia la autoridad a `IMADA_MIGRATED`, invalida la recuperación anterior y registra auditoría.
8. Desde IMADA, el usuario establece su contraseña mediante el enlace de recuperación. Verificar sesión, jornada nativa, historial, PDF y evidencia privada con el usuario autorizado. Comparar los conteos históricos y revisar la auditoría `TRANSFER_HISTORICAL_ACCOUNT_TO_IMADA`.

```bash
pnpm exec tsx tools/credential-authority/transfer-historical.ts \
  --manifest "$IMADA_TRANSFER_MANIFEST" --sha256 "$IMADA_TRANSFER_DIGEST"
```

## Criterio de corte y reversión

Autorizar solo con respaldo restaurado, cero jornadas abiertas, sesión PHP revocada, identidad revisada y propietario del canal de correo confirmado. No reactivar PHP para una identidad ya transferida mientras pueda iniciar jornadas en IMADA. PHP y Calendar carecen de una exclusión distribuida coordinada.

Si el paso transaccional falla, comprobar la autoridad y la auditoría antes de reintentar. Si falla la validación posterior, suspender la operación de esa identidad y mantener PHP retirado mientras se diagnostica. Si se aprueba una reversión, primero impedir nuevas jornadas en IMADA, cerrar o conciliar las activas, revocar sesiones y recuperaciones nuevas, y conservar las jornadas y adjuntos nativos ya generados. Un responsable autorizado restaura de forma acotada la autoridad y la política de credenciales anteriores a partir del respaldo revisado. Verificar la identidad y ambas bitácoras antes de reactivar PHP. No existe un comando de rollback automático en el candidato. Ensayar el procedimiento en una restauración aislada antes de un corte real.

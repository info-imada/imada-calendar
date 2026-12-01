# Lista técnica de preproducción de IMADA

| Servicio | Estado | Evidencia o condición pendiente |
| --- | --- | --- |
| MariaDB de QA | PASS | Marcador `calendar-isolated-qa-v1`, instancia etiquetada, puerto de loopback. La DDL aditiva se aplicó al esquema descartable. |
| MariaDB productiva | BLOCKED | Confirmar versión, esquema, permisos, réplica, restauración y duración de ALTER TABLE con datos y carga representativos. Coordinar la migración antes de habilitar el nuevo binario. |
| Control Horario en producción | BLOCKED | Inventario de identidades, jornadas activas, confirmación de sesiones revocables y respaldo restaurado. Mantener `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false`, el contrato de escritura de contraseñas sin habilitar y `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER=php`. |
| Cloudflare R2 | BLOCKED | Confirmar bucket privado, origen CORS por entorno, alcance mínimo de credenciales, caducidad de firmas y expiración de reservas. S3Mock valida el contrato local de subida, confirmación y lectura privada. |
| Resend | BLOCKED | Revisar dominio, origen HTTPS de enlaces, entregabilidad, propietario de completados y rotación de credenciales. El proveedor HTTP sintético acepta solo `@example.invalid`. |
| Autenticación y sesiones | PASS en QA | Preservar NextAuth, recuperación por token de un solo uso, versionado de credenciales y los permisos territoriales. Verificar cookies, origen HTTPS y secreto configurado antes de un despliegue. |
| Tareas programadas | BLOCKED | Confirmar identidad del scheduler, secreto de ejecución, outbox, ausencia de workers duplicados y propiedad del correo histórico. |
| PDF y adjuntos | PASS en QA | Verificar autorización por jornada y permisos de actividad. Mantener límites de memoria y bytes del pipeline, enlaces autenticados y presupuesto de tiempo del runtime. Confirmar estas condiciones con R2 de preproducción. |
| Supabase | No aplica | IMADA usa Prisma con el adaptador MariaDB. Supabase no interviene en el flujo de jornada. |
| Corte real y despliegue | BLOCKED | Requieren autorización independiente. Seguir el [procedimiento de transferencia](2026-11-30-historical-transfer-runbook.md). |

## Configuración por entorno

Revisar presencia y alcance de `DATABASE_URL`, `DIRECT_DATABASE_URL`, `CONTROL_HORARIO_DATABASE_URL` o `LEGACY_DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` y `NOTIFICATION_JOB_SECRET`. Confirmar que variables de aislamiento y proveedores simulados no se configuren en producción. El reporte registra nombres, sin valores.

## Secuencia y salida segura

1. Restaurar un respaldo en una instancia aislada y ensayar las migraciones.
2. Confirmar que el binario anterior funciona con las columnas adicionales. La reversión del binario puede dejar las columnas aditivas presentes. Proteger las jornadas con actividades registradas frente a cualquier edición mediante una versión que desconozca la relación nueva.
3. Verificar lectura histórica y documentos, con escritura compartida desactivada. Hacer pruebas de escritura solo con datos sintéticos.
4. Confirmar el resultado de la regresión y revisión visual. Registrar quién autoriza un despliegue por separado.

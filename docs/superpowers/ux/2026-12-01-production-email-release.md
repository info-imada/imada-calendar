# Publicación de IMADA y correos transaccionales

## Correo

La configuración local y el ejemplo usan `RESEND_FROM_NAME="Registro de Tarea IMADA"`. El código normaliza los cinco nombres antiguos al nombre oficial, incluso si aún queda un valor antiguo en el proveedor. La auditoría conservó rutas, identificadores, asuntos operativos, destinatarios, permisos y enlaces firmados de adjuntos.

La fuente del deployment activo construía la URL del logo con el origen de la aplicación. Verifiqué el JPEG público de 465 × 290 px y su integridad mediante comparación SHA-256. El navegador pudo abrirlo directamente. Al solicitarlo como imagen desde otro sitio, Vercel devolvió un desafío HTTP 403 y el navegador rechazó la respuesta HTML. El renderer ahora usa el JPEG optimizado en un adjunto `image/jpeg` en base64, con el mismo identificador CID en el HTML y en el mensaje del proveedor. El correo conserva su marca en texto cuando el recurso no está disponible en el paquete. La traza de archivos de Next incluye el JPEG.

La plantilla compartida actualiza cabecera, título, preheader, pie y composición responsive. Revisé 16 variantes sintéticas de cuenta, actividades y jornadas. El preview resuelve el CID con los mismos bytes del adjunto y comprobó carga a 320 y 1024 px en Chromium y WebKit. El flujo de invitación comprueba el payload real del SDK en Resend sintético. Se conservan las pruebas de recuperación, credenciales y PDF adjunto. La bandeja real Gmail/Outlook queda fuera de esta comprobación.

## Base y compatibilidad

La conexión directa y la de runtime local coinciden en servidor y esquema. La inspección de solo lectura identificó MariaDB `10.11.19`, 55 tablas InnoDB y las tablas Calendar y PHP esperadas. La última migración aplicada es `20261126120000_credential_authority_and_recovery`. Siguen pendientes `20261130150000_add_imada_migrated_authority` y `20261130160000_work_log_activities`. [Orden, DDL y rollback](2026-12-01-phase-5-release.md)

Restauré la copia sintética previa en MariaDB 10.11 con red limitada a loopback. Prisma aplicó las dos migraciones en orden. Compilé el SHA `d81e219feea86ff7454b01e9e3eadd47306fec0d` que sirve Production y confirmé health, login y acceso autenticado a Calendario, Registro, Equipo y Administración sobre ese esquema. El ensayo se hizo con autoridades existentes y quedó aislado de producción.

El respaldo de datos productivos quedó bloqueado antes de exportar filas. El cliente `mariadb` rechazó el enlace con TLS exigido porque el servidor remoto no lo ofrece. La consulta de metadatos confirmó `have_ssl=DISABLED`. Se necesita exportar en el servidor mediante un acceso autorizado de hosting o usar un canal cifrado con la misma base. Al disponer de ese canal sigue pendiente comprobar la integridad del respaldo y restaurarlo antes de ejecutar `prisma migrate deploy`. Los cambios de esquema de esta fase se ejecutaron exclusivamente en QA. [Cifrado en tránsito de MariaDB](https://mariadb.com/docs/server/security/encryption/data-in-transit-encryption/secure-connections-overview)

## GitHub y Vercel

El navegador autenticado de Brave confirmó el proyecto `imada/imada-calendar`, enlazado a `info-imada/imada-calendar`. Production sigue `master`, Next.js y Node `22.x`, con la raíz por defecto. Vercel mostraba `READY` en el deployment `5gMNrNUb4gs4rYEmqWuECMoVoHcG`, asociado al SHA anterior `d81e219feea86ff7454b01e9e3eadd47306fec0d` en `https://imada-calendar.vercel.app`. Los comandos del repo son `pnpm install --frozen-lockfile` y `pnpm build`. La configuración observada indica que un push a `master` dispara Production. La transición a `main` queda pendiente de coordinar con GitHub después de la publicación segura.

`RESEND_FROM_NAME` está asignada a Production y Preview en Vercel. La edición solicitó un código del buzón `info@imadamaq.com`. La variable remota requiere una sesión que complete esa verificación. El cambio de una variable se hace efectivo en un deployment nuevo. [Variables de entorno de Vercel](https://vercel.com/docs/environment-variables/managing-environment-variables)

El release sigue en `codex/imada-refinamiento-definitivo`. `origin/master` y el deployment sirven el SHA anterior. Control Horario respondió HTTP 200 y su acceso y datos permanecieron sin cambios. El smoke autenticado y los logs del candidato corresponden a la futura publicación. La transferencia de IT1 sigue siendo una operación individual separada.

En el navegador, el login público cargó, el health check devolvió `{"status":"ok"}` y `/work-logs` redirigió a login sin sesión. Estos resultados corresponden al deployment anterior.

## Resultados de regresión

- Playwright visible. Chromium 31/31 y WebKit 31/31, incluidos recuperación, activación, remitente canónico a partir de una configuración antigua, JPEG CID y descarga de PDF.
- Vitest. 569 aprobadas y 15 opt-in ejecutadas aparte. Las 15 pasaron en MariaDB sintética, historial compartido y bcrypt de Illuminate.
- Plantillas. 64 comprobaciones de render de 16 variantes entre ambos motores y tamaños. Galería local `../revision-publicacion-2026-12-01/` junto al repositorio.
- TypeScript, ESLint, Prisma validate/generate, build con Node 22 y `git diff --check` aprobados.

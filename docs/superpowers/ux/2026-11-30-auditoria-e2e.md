# Auditoría E2E de Registro de Tarea IMADA

## Resumen ejecutivo

La auditoría retomó el candidato de la fase 3 en `codex/imada-refinamiento-definitivo`, HEAD `d81e219feea86ff7454b01e9e3eadd47306fec0d`. Los recorridos se ejecutaron con navegadores visibles y datos sintéticos. Se corrigieron dos bloqueos de autenticación. La galería incluye evidencia del estado anterior, las correcciones, los módulos y el PDF de una jornada terminada.

## Hallazgos y correcciones

| Hallazgo | Causa raíz | Corrección y comprobación |
| --- | --- | --- |
| Un enlace de recuperación mal formado pedía dos veces una contraseña antes de mostrar un error. | El formulario interpretaba cualquier fragmento como un token de restablecimiento. | El formulario ahora valida el formato, limpia el fragmento de la URL y ofrece inmediatamente solicitar otro enlace. Se conserva la validación de vigencia y uso único en servidor. |
| Un token rechazado dejaba al usuario en el formulario de contraseña sin acceso directo a otra solicitud. | El aviso de error recomendaba pedir un enlace nuevo mientras el token seguía determinando el modo del formulario. | «Solicitar otro enlace» vuelve al campo de correo, elimina los valores de contraseña y devuelve el foco al campo. |
| Un 503 en la comprobación inicial de seguridad dejaba bloqueado el inicio de sesión. | La comprobación se ejecutaba al montar el formulario y el estado sin token no tenía una transición de reintento. | El botón «Reintentar conexión» repite la comprobación y conserva los valores ya introducidos. La entrega de credenciales sigue condicionada al token de seguridad. |
| Dos recorridos de evidencia fallaron tras reiniciar Docker. | S3Mock usa almacenamiento temporal. El bucket `fixture` faltaba tras el reinicio. | Se restableció y verificó el bucket sintético en loopback. Pasaron las repeticiones de subida, descarga y generación de PDF. |
| La apertura de una actividad recién creada variaba en WebKit. | La prueba forzaba una navegación documental mientras terminaba la actualización posterior al guardado. | El recorrido espera el cierre del formulario y abre el resultado desde la búsqueda de Agenda. Comprueba edición, reasignación, un comentario interno y cancelación. |

### Archivos de esta iteración

- `src/features/authentication/login-form.tsx` y `password-recovery-form.tsx`
- `src/features/authentication/login-form.test.tsx` y `password-recovery-form.test.tsx`
- `e2e/specs/anonymous-access.spec.ts` y `isolated-authenticated.spec.ts`
- Este informe. La galería, los datos de ejecución y las trazas se guardaron fuera del repositorio.

## Cobertura funcional

| Área | Estado | Evidencia |
| --- | --- | --- |
| Inicio de sesión | PASS | Credenciales válidas e inválidas, rutas privadas, destino de retorno, sesión y cierre. 503 inducido, reintento de seguridad y credenciales conservadas. |
| Recuperación y cambio | PASS | Enlace mal formado, emisión por correo local, cambio de contraseña, rechazo de la anterior, nuevo inicio de sesión, invalidación de sesión, expiración y uso único. Cambio desde una sesión iniciada con rechazo de contraseña actual incorrecta y acceso con la nueva. |
| Activación y estados de cuenta | PASS | Invitación de un solo uso, acceso pendiente, rechazo de cuenta suspendida, cuenta transferida sintética y bloqueo histórico con escrituras desactivadas. |
| Registro y jornada | PASS | Inicio directo desde Registro, jornada independiente, jornada vinculada, concurrencia en dos pestañas con un solo registro, guardado de borrador, confirmación de finalización, completado e historial. |
| Historial y documentos | PASS | Filtros y cursor, detalle, permisos, PDF A4 descargado desde la interfaz, correspondencia con el PDF recibido en el correo sintético. El PDF de prueba contiene dos JPEG de 7 MB con orientación horizontal y vertical. |
| Adjuntos | PASS | Carga de JPEG desde el formulario, visor, flechas, Escape, retorno de foco, apertura del original desde móvil y rechazo de acceso desde otra cuenta. El contrato de presign también cubre reserva, confirmación y rechazo de objetos incompletos. |
| Calendario | PASS | Agenda, Mes, Semana y Técnicos. Búsqueda más allá de 250 actividades, paginación y exclusión de resultados por DENY territorial antes del conteo. Navegación temporal, filtros, teclado, comparación por técnico, creación, edición, reasignación, recurrencia, comentarios y cancelación. |
| Equipo y permisos | PASS | Directorio grande, búsqueda, paginación, creación por invitación, asignación y revocación por alcance. Una solicitud posterior de la cuenta revocada recibe 403. |
| Administración | PASS | Altas de países, creación y edición de equipos y clientes, desactivación de clientes y ubicaciones, confirmación de bajas de fixtures, creación de roles, concesión y retirada de permisos. |
| Notificaciones | PASS | Estado compartido entre páginas, lectura, foco al cerrar el panel, separación por destinatario y comprobación de deduplicación en integración. |
| Responsive y accesibilidad | PASS | 18 anchos de 320 a 2560 px en las rutas operativas, alturas reducidas y temas claro y oscuro. Axe en 116 estados sin infracciones detectadas. Recorridos de teclado y foco en filtros, navegación, calendario, notificaciones y evidencias. |

## Regresión y diagnóstico

| Control | Estado | Resultado |
| --- | --- | --- |
| Vitest | PASS | 557 aprobadas. Las 15 omitidas por defecto se ejecutaron bajo opt-in por separado. |
| MariaDB y bcrypt | PASS | 13 integraciones en esquema descartable, 1 de historial compartido y 1 de interoperabilidad bcrypt con Illuminate. Las 15 también constaban como completadas en los registros de la sesión anterior. |
| Playwright visible, primera pasada | FAIL, corregido | 57 aprobadas y tres fallidas. Dos por bucket no inicializado y una por la carrera de navegación. |
| Playwright visible, repetición dirigida | PASS | Seis pruebas aprobadas en los dos motores sobre los escenarios afectados. |
| Playwright visible, regresión final | PASS | 60 aprobadas, 30 en Chromium y 30 en WebKit, sin pruebas omitidas ni fallos en esta pasada. |
| Red y consola | PASS con fallos inducidos | El recorrido de navegación independiente registró cero errores. Las trazas incluyen 401/403/404/405/409 esperados y el 503 inducido. El arranque inicial registró 404 del bucket sintético. En la regresión se registró 1 aviso de fallback de navegación RSC al abrir Historial desde la prueba de jornada en WebKit. El escenario completó la navegación y descargó el PDF. Las 60 trazas muestran tráfico HTTP exclusivamente en los orígenes locales de la aplicación y S3Mock. |
| Estáticos | PASS | TypeScript, ESLint, Prisma validate, build de producción con Node 22.23.5 y `git diff --check`. |

## Aislamiento, límites y preparación

- Se verificaron etiqueta de propósito, puertos de loopback y marcador de MariaDB. Los destinatarios del proveedor de correo sintético se limitaron a `@example.invalid`. No se enviaron correos reales ni se alteraron cuentas, jornadas o adjuntos históricos reales. La prueba de credenciales y escrituras Laravel usó exclusivamente filas sintéticas. Se verificó también una configuración con las escrituras históricas desactivadas.
- **BLOCKED · Instancia original.** En la primera sesión, `localhost:3000` había respondido y se abrió el formulario de recuperación. Al reanudar, el puerto no tenía listener y Docker estaba detenido. Se recuperaron únicamente los servicios de QA. Los recorridos de escritura usaron el candidato local aislado en el puerto 39261. El escenario de restricción histórica se sirvió en el puerto 39262 con escrituras históricas desactivadas.
- **BLOCKED · Varias actividades asociadas a una misma jornada.** El modelo actual tiene un vínculo opcional a una sola actividad. Se probaron los recorridos independiente y vinculado, además de la gestión de actividades en Calendario. Asociar varias a una misma jornada requiere un cambio funcional de contrato.
- **BLOCKED · Validación externa.** Entrega real por Resend, Cloudflare R2, coexistencia con PHP desplegado y lectores de pantalla o dispositivos físicos quedan fuera de la ejecución aislada. Axe registra los estados examinados y no certifica conformidad WCAG completa.
- Recomendación. Candidato local para revisión técnica. Para decidir una salida a producción queda pendiente un preflight de la infraestructura real y una revisión de las cuentas históricas. Esta auditoría cubre el comportamiento de los servicios simulados y los casos de coexistencia reproducidos en MariaDB.

## Evidencias y Git

- [Galería de capturas y PDF](../../../../revision-e2e-2026-11-30/index.html).
- Trazas originales en `/tmp/imada-e2e-review/traces`, repeticiones en `/tmp/imada-e2e-review/traces-retest` y última regresión en `/tmp/imada-e2e-review/traces-confirmed`. Los resultados Axe y registros están junto a las trazas.
- Se mantuvo el HEAD, los cambios previos y `next-env.d.ts`. El índice permanece vacío. Sin commit, push, merge ni despliegue.

# Registro de Tarea IMADA · Refinamiento del 27 de noviembre de 2026

El candidato local se verificó sobre `master`, base `d81e219feea86ff7454b01e9e3eadd47306fec0d`. Al reanudar había cambios pendientes de la ejecución anterior en autenticación, correo, descargas, formularios, paginación y pruebas. Se conservaron y se probó el resultado acumulado. `next-env.d.ts` conserva el contenido previo al build. Los cambios siguen en el worktree, sin commit nuevo, push ni despliegue.

La galería está fuera de Git, en `../review-refinement-2026-11-27/index.html` respecto a la raíz del repositorio. Contiene las capturas actuales en ambos motores, la composición anterior del login, recorridos de formularios, correos de muestra y PDF renderizados. `archivos-del-candidato.txt` enumera los cambios pendientes, incluidos los archivos nuevos.

## Decisiones y cobertura

| Superficie | Cambio | Verificación o evidencia |
| --- | --- | --- |
| Login, recuperación, activación y cambio de contraseña | Una sola composición centrada de 464 px máximos, logo original, controles de 16 px, contraseña visible bajo demanda, acción principal de ancho completo y recuperación junto al campo. Activación histórica secundaria. Mensajes inline y confirmaciones Sonner al iniciar sesión, activar y cambiar contraseña. | `login-light-390.png`, `login-dark-1440.png`, login anterior y pantallas de recuperación, restricción y cambio en la galería. Pruebas de credencial válida e inválida, destino solicitado, recuperación y sesión revocada. |
| Shell | Orden y visibilidad según permisos efectivos. Cuenta y cierre accesibles en los tamaños revisados. Se conserva la navegación interna sin recargar el documento tras login y sign-out. | Chromium/WebKit con perfiles administradores, técnicos, pendientes y suspendidos. Capturas del rail y menú de tablet. |
| Registro e historial | Se conserva el inicio independiente y vinculado. Historial conserva resultados mientras cambia de página, dos controles comparten cursor y filtros. La descarga del PDF presenta preparación, error y liberación del recurso temporal. Exportar confirma su inicio. | Jornada completa en ambos motores, historial y detalle con evidencia, descargas y S3/correo simulados. |
| Calendario y actividades | Cuatro vistas conservadas. Paginación superior e inferior en Agenda en modo lista. Las vistas de programación conservan sus intervalos. Paginación local de comentarios y cronología sobre las colecciones que ya devuelve el detalle. | Cuatro vistas, creación, edición, cancelación, recurrencia, detalle y permisos. Capturas a 390, 820 y 1440 px. La paginación de Agenda opera sobre los resultados de la consulta actual. |
| Equipo | Directorio en tabla y presentación móvil adaptativa. Búsqueda, filtros, orden, dos paginadores y perfil conservan estado. Formulario de alta con activación por correo para cuentas nativas, edición y acceso contextual. Skeleton ajustado al directorio. La búsqueda se habilita tras la hidratación para que WebKit conserve el primer texto introducido. | Directorio sintético superior a 520 personas, sincronización de los dos paginadores, conservación de página, búsqueda y orden al cerrar el perfil, y concesión/revocación efectiva con alcance. Se conserva el contrato actual de carga del directorio autorizado. |
| Administración | Catálogos y formularios de países, equipos, clientes, ubicaciones y roles. Clientes y ubicaciones largas usan paginación por colección. Límites, validaciones y confirmaciones inline. Skeleton de secciones y filas. | Pruebas sobre catálogos y revocación, capturas de formularios, validaciones y diálogos. La edición de países sigue fuera del contrato existente. |
| Notificaciones | Se conserva la lectura aislada por destinatario. La API acepta una página acotada y recupera solo esa página; el polling del contador consulta únicamente los pendientes. Dos controles comparten página, con error recuperable. Confirmación al marcar todas como leídas. | Página 2 desde el control inferior, mismo indicador arriba y abajo, tabulación dentro de la bandeja, Escape y retorno al disparador en ambos motores. Integración del inbox en MariaDB aislada. |
| Correo | Marca IMADA y logo oficial inline mediante CID, enlaces de un solo uso y estado real de envío/cola. La recuperación histórica conserva su autoridad y condiciones de convivencia. | 16 variantes HTML/texto renderizadas y 32 capturas a 390/820 px. Las pruebas del transporte inspeccionan el CID y los enlaces. La alternativa de entrega manual sigue disponible en la interfaz administrativa autorizada. El mensaje de invitación solo contiene el enlace. Los previews HTML usan data URI del mismo logo. |

### Componentes compartidos y causa de la alerta de foco

Se adaptó el estado único y la posición dual de `src/components/shared/data-table.tsx` de Revvio en `CollectionPagination` y `PagedCollection`. Se reutilizaron las primitivas instaladas de IMADA y la división encabezado/cuerpo/acciones de `form-dialog-content.tsx` y `mobile-form-surface.tsx` como referencia para formularios. El historial mantiene navegación por cursor. La paginación local de comentarios, ubicaciones y cronología respeta los límites de las colecciones que ya entregaba cada módulo. Agenda en tablero, Mes, Semana y Técnicos operan por fecha o agrupación.

Los guards que Base UI instala alrededor del portal no modal de escritorio podían entrar en el árbol de foco como descendientes de un contenedor con `aria-hidden`. La bandeja usa la opción oficial `modal="trap-focus"` de `Popover.Root` y `Popover.Close` visible, con el Drawer móvil conservado. Las pruebas de componente inspeccionan el estado de lectura dentro de la bandeja y el contador tras cerrarla. Las de navegador comprueban el recorrido real con teclado.

Sonner sigue siendo el único sistema de toast. Las confirmaciones duraderas de recuperación se presentan inline y con estado accesible. Los errores de campo y de credenciales permanecen junto al formulario, incluso después de que pasaría un toast. Los skeletons de Equipo y Administración reproducen la estructura visible y se suman a los de Registro, Calendario y Actividades.

## Regresión y evidencia

| Verificación | Resultado |
| --- | --- |
| Vitest general | 550 aprobadas. 14 omitidas por requerir opt-in. |
| Opt-ins de la suite general | 14 casos únicos aprobados por separado. Incluyen 7 de MariaDB descartable, 3 de recuperación nativa, inbox, concurrencia de roles, historial compartido y bcrypt Laravel/Node. |
| Playwright | 42 aprobadas, 21 en Chromium y 21 en WebKit. La suite general pasó los 40 recorridos y el de alta e invitación se ejecutó aparte en ambos motores. Valida el toast de aceptación del correo, el canje único, el rechazo de reutilización y el inicio de sesión. Bases, objetos y correo exclusivamente sintéticos. |
| PDF | 11 aprobadas con fixture HEIC real opt-in. Se renderizaron descargas y correos sintéticos de ambos motores, dos JPEG grandes, PNG y casos de fallback. El caso de dos JPEG procesó 14,8 MB de entrada y produjo 0,995 MB en 141 ms locales. El máximo RSS fue de unos 268 MiB para ese proceso de prueba. |
| TypeScript, ESLint y Prisma | Aprobados. Prisma validate pasó y el build generó el cliente. |
| Build | Producción compilada con Node 22.23.5. `git diff --check` pasó tras restaurar el archivo generado de Next. |
| Responsive | Los cuatro módulos principales, de 320 a 2560 px, con 18 anchos incluidos límites de breakpoint. Claro y oscuro, alturas reducidas y comprobación por separado de reflow equivalente a 200 %/400 % en seis rutas. |
| Accesibilidad | Axe con 32 escenarios y cero infracciones reportadas, incluido el popover abierto. Tab, Escape y restauración de foco comprobados en ambos motores. |
| Correos | 16 vistas con datos sintéticos, revisión en 390/820 px y recuperación/activación en aislamiento. |

El primer ensayo de invitación navegó a Equipo antes de que terminara el login. Se sincronizó la prueba con la llegada a Calendario y el recorrido pasó en ambos motores.

## Límites y estado

- El zoom se simuló mediante tamaño CSS equivalente y escala de dispositivo. No se verificaron el control de zoom del navegador de escritorio, el teclado de un móvil físico, VoiceOver ni Safari físico. WebKit se ejecutó desde Playwright. Axe cubre los estados enumerados y no constituye una certificación WCAG.
- Las 16 variantes de correo se renderizaron en Chromium y el proveedor fue sintético. Queda pendiente la visualización en clientes comerciales y la entrega real. El PDF usa el renderer compartido y se verificó en ambos canales sintéticos. Los archivos regenerados no se consideran idénticos byte a byte.
- HEIC/HEVC mantiene un enlace autorizado y mensaje de fallback cuando no hay decoder compatible. El PDF de prueba con JPEG contiene imágenes sintéticas, cuyo patrón gris permite verificar contenido, proporción y carga sin exponer fotografías reales.
- Se conservaron los flags y la autoridad de credenciales Laravel. La integración local de convivencia no demuestra exclusión atómica entre los dos procesos productivos.
- **Implementación local** lista para revisión del candidato. **Regresión aislada** aprobada en las suites indicadas. **Aprobación visual del responsable y publicación** pendientes. **Convivencia productiva** fuera de la validación local.

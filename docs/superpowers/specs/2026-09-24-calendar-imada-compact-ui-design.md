# Calendar IMADA — sistema operativo compacto

## Intención y límites

Una persona sin experiencia debe reconocer la tarea principal de cada pantalla, encontrarla en móvil sin desplazamientos innecesarios y completar formularios sin comprender detalles técnicos. La interfaz debe ser cómoda desde 320 px y aprovechar el ancho disponible en tablet y escritorio. El diseño conserva la identidad IMADA y los temas existentes.

Este trabajo modifica presentación e interacción. Las reglas de RBAC, scopes, autorización de servidor, actividades, jornadas compartidas en `work_logs`, notificaciones, correo, PDF, adjuntos, R2 y exportación conservan sus contratos. No cambia Prisma ni crea migraciones. No se hace commit, push ni deploy. `/e2e-action-probe` queda fuera del rediseño y mantiene sus guardas actuales.

## Sistema visual

- Una página muestra título, ayuda breve y como máximo una acción primaria visible. Búsqueda y vistas quedan cerca del contenido; filtros secundarios se abren cuando se necesitan. Métricas solo si orientan una decisión.
- Reducir superficies superpuestas: `page-shell` organiza el ancho; se usa una Card o un borde solo cuando el contenido necesita separación táctil o semántica. Las secciones internas se separan con espacio o divisores sutiles.
- Usar tipografía y espaciado para la jerarquía. Los controles y estados mantienen tokens de `globals.css`; el verde de marca identifica la acción principal, no todo el contenido.
- Mantener áreas táctiles de al menos 44 px en las acciones usadas en móvil, foco visible, etiquetas, errores asociados y movimiento reducido.
- Mostrar `IMADA` cuando el dato de presentación sea `IMADA — Control Horario`; no modificar el valor almacenado. Aplicar el helper central a Agenda, calendario, actividad, jornada, correo, PDF y exportación.

## Contratos de componentes compartidos

| Patrón | Fuente y evolución | Contrato de uso |
| --- | --- | --- |
| `PageHeader` | `src/components/product/page.tsx` | Título, descripción corta y acción primaria; la descripción puede ocultarse o acortarse en móvil sin perder información esencial. |
| `ResponsiveToolbar` | Evolución de `OperationalToolbar` | Reúne selector de vista, periodo y acciones secundarias; admite wrap deliberado, sin Card exterior. |
| `FilterBar` | Existente | Búsqueda principal permanece visible; filtros secundarios se colapsan en móvil y cuando el ancho desktop sea insuficiente. |
| `MobileFilterSheet` | Composición del Drawer de `FilterBar` | Filtros con contador de activos, aplicar/cerrar, limpiar solo cuando procede, foco gestionado por la primitiva UI. No duplica estado de filtros. |
| `ResponsiveDataView` | Existente | Tabla o lista densa en escritorio y filas/tarjetas accesibles en móvil; mismas acciones y permisos. |
| `EmptyState`, `ErrorState`, `LoadingState` | `src/components/product/states.tsx` | Explican el estado y ofrecen una acción recuperable cuando existe. Skeleton solo para carga real. |
| `StatusBadge`, `PriorityBadge` | `src/components/product/badges.tsx` | Código visual más texto legible; nunca solo color ni enum interno. |
| `FormSection` | `src/components/product/forms.tsx` | Agrupa campos relacionados; variante sin caja para formularios dentro de Sheet/Card ya delimitados. |
| `StickyFormActions` | Evolución de `FormActions` | CTA principal visible y seguro respecto al teclado y safe area móvil; no tapa el último campo. |
| `ResponsiveDialog/Sheet` | Evolución de `ResponsiveSheet` + Dialog existente | Sheet cómodo en escritorio; Drawer o panel pantalla completa en móvil, foco gestionado y contenido con scroll. Una única implementación funcional. |

No se instala otra biblioteca visual. Se reutilizan ShadCN/Base UI, Tailwind y React Big Calendar ya presentes.

## Layout y navegación

En móvil, el header ofrece identidad de página, campana y acceso a cuenta; la navegación inferior muestra los destinos principales con etiqueta. `Más` contiene destinos secundarios autorizados, tema y salida. El contenido debe reservar safe area y no quedar bajo la navegación. En tablet el sidebar puede permanecer compacto; en escritorio muestra etiquetas. El estado activo se comunica por `aria-current` y apariencia.

## Calendario

El periodo, navegación, vista y filtros forman una sola zona de herramientas. Mes en escritorio mantiene una grilla ligera: celdas con altura útil, título de evento visible y `+N más` para exceso. La semana y técnicos abren alrededor del horario operativo 07:00–19:00, con control explícito para ver el día completo; los eventos fuera del horario permanecen accesibles. El header de día y los recursos mantienen referencia durante el scroll interno. El calendario no crea una página de 24 horas como altura inicial.

En móvil no se comprime la grilla: mes ofrece calendario compacto/lista de días con actividades; semana usa navegación por día y lista cronológica; técnicos usa selector de técnico y lista de sus eventos con opción “Sin asignar”. Los mismos eventos y permisos alimentan todas las variantes. Seleccionar un evento abre el detalle existente; crear desde un intervalo conserva hora/fecha preseleccionadas.

## Actividad y Agenda

El formulario conserva sus tres grupos de datos, pero presenta primero información y programación; asignación usa valores seguros ya cargados, dependencias país→equipo→técnico, y opciones avanzadas colapsadas. No se elimina un campo requerido por servidor. En móvil, panel a pantalla completa con footer fijo y scroll propio; en escritorio, ancho suficiente y dos columnas solo cuando reduce esfuerzo. Cambiar de paso no borra valores. Los mensajes de error se muestran junto a campo y resumen cuando bloquean el paso.

Agenda muestra búsqueda y selector lista/estado; filtros secundarios aparecen de forma progresiva. Lista agrupa por fecha; kanban usa columnas compactas en escritorio y selección de estado o desplazamiento horizontal accesible en móvil. El detalle coloca título, estado, responsable, horario y CTA contextual antes de campos secundarios, comentarios y auditoría. El indicador de jornada vinculada sigue visible sin competir con el estado principal.

## Registro de tarea

Registrar prioriza elegir una actividad e iniciar. Una jornada activa muestra primero estado, cronómetro y siguiente acción; datos del trabajo y evidencia quedan debajo. Cliente/ubicación/modelo se precargan desde la actividad y pueden corregirse. La zona de adjuntos se compacta; cámara, archivos, imágenes, PDF y vídeo se distinguen por tipo, con progreso y feedback. En móvil, el CTA de guardar/finalizar/completar permanece visible sin cubrir campos.

Historial presenta búsqueda principal, estado y fechas secundarias, contador y actualizar/exportar discretos. En móvil, filas compactas muestran fecha, cliente, referencia, técnico, duración y estado; un detalle abre la misma fuente de datos y permisos que la tabla desktop. La ausencia de resultados tiene mensaje y opción de limpiar filtros. No se muestra el origen técnico ni se permite modificar datos de Laravel desde UI.

## Equipo, administración y acceso

Equipo muestra persona y estado primero, luego rol, alcance y disponibilidad; lista densa desktop, filas apiladas móvil. Settings organiza territorios, clientes y roles como secciones reales existentes y conserva confirmaciones de borrado. Las páginas de login, cambio de contraseña y acceso pendiente comparten marca, ancho legible, foco inicial apropiado, autofill y errores claros. No se inventan secciones de preferencias o perfil sin datos reales.

## Notificaciones

La campana mantiene el modelo, alcance, refresco y acciones actuales. La presentación da prioridad a no leídas, fecha legible/relativa, título y resumen; dropdown desktop y Drawer móvil tienen estados de carga, vacío y error. No se crea otro centro de notificaciones ni polling adicional.

## Estados, accesibilidad y verificación

Todas las vistas cubren carga, vacío, error recuperable y falta de permisos cuando aplica. Mutaciones muestran pendiente, bloquean doble envío y conservan valores ante error. Las acciones por icono tienen nombre accesible; la navegación con teclado llega a controles y detalles. La UI no corta textos largos sin una vía para verlos enteros.

Validación mínima: 320×568, 375×812, 430×932, 768×1024, 1024×768, 1280×800 y 1440×900; tema claro y oscuro; datos vacíos y densos; teclado y foco. Las pruebas automatizadas fijan los contratos de componentes compartidos, variantes móvil, persistencia de formularios y ausencia de regresiones. Los tests de dominio existentes, TypeScript, lint y build deben permanecer verdes. El E2E usa únicamente una URL y entorno autorizados; no se inicia en producción por este rediseño.

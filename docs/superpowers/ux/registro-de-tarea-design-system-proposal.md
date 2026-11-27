# IMADA · Sistema visual consolidado

El logo corporativo es el JPEG de 1024 × 1024 de `public/imada-logo.jpg`. La placa utiliza la imagen original con Next Image, respeta su proporción y encuadra el área impresa. Su fondo blanco permite reconocer el mismo logotipo con ambos temas. El verde oficial `#7CBB3B` identifica la acción principal y la vista seleccionada. El texto del botón usa `--primary-foreground`. Hover, pulsación, foco, superficies y estados se resuelven con los tokens de `src/app/globals.css`.

## Navegación y composición

El shell ubica los destinos y utilidades según el espacio disponible. El teléfono tiene cabecera con marca y avisos, destinos frecuentes en el dock y cuenta en Más. La tablet tiene un rail con expansión y el escritorio una barra lateral con preferencia de contracción. La campana se sitúa con las utilidades en el rail y la barra lateral. Los permisos efectivos existentes determinan los enlaces. El módulo activo se reconoce en la navegación. Un único título organiza la página.

La clase optativa `workspace-page` en PageContainer identifica las páginas de trabajo de superficie abierta. La composición del shell es independiente de la lista de rutas piloto. Un módulo nuevo puede usar la misma estructura conservando su modelo y sus acciones.

## Contenido y controles

| Uso | Decisión aplicada |
| --- | --- |
| Lectura | Manrope y DM Sans. Fecha o nombre de persona como ancla. Horas y conteos tabulares. Correo, cliente y alcance se leen como información secundaria, con posibilidad de salto de línea. |
| Navegar entre vistas | Agenda, Mes, Semana y Técnicos son opciones directas en todos los tamaños. Administración mantiene sus tres secciones directas en todos los tamaños. |
| Trabajar con colecciones | Búsqueda en contexto. La Agenda reserva un solo control para filtros y preferencias. Equipo expone los estados como filtros mutuamente excluyentes, ordenación independiente y doce personas por página. El total abarca el conjunto autorizado. |
| Mostrar relaciones | La fecha agrupa actividades y la hora distingue intervalos. El país contiene equipos; se abre inicialmente el primero del catálogo y los controles actúan dentro del país seleccionado. En Equipo, cada grupo de roles conserva el alcance concreto. |
| Editar | Un editor, un cuerpo desplazable y un pie con Guardar. Título, tipo, prioridad, horario, destino y asignación quedan disponibles en el cuerpo. Solo la descripción opcional y las opciones adicionales se despliegan. Los errores de descripción abren el campo. |
| Delimitar | Divisores para cambios de día, filas y bloques de formulario. Color semántico en estado, texto para prioridad, peso tipográfico para identidades. Bordes de control y superficie única del overlay. |
| Regresar | Cerrar el detalle conserva la colección, la búsqueda y la página. Descartar un borrador requiere confirmación. Cambiar de actividad reinicia los valores y el indicador de edición de ese registro. |

La propuesta v2 se somete a revisión visual en las cuatro superficies piloto. La trazabilidad con los archivos de Revvio está en [el análisis de referencia](registro-de-tarea-revvio-reference-analysis.md). La evidencia renderizada y los límites de verificación están en [la revisión del piloto](registro-de-tarea-visual-pilot-review.md).

## Revisión v3

Las cuatro vistas del calendario son directas también en teléfono. Se recupera el título Calendario para identificar el módulo. Cada visita limita el título a dos líneas y ofrece su texto completo en el detalle.

El editor distingue Trabajo, Programación y Asignación. Tipo y prioridad se apilan en teléfono para admitir valores largos. La recurrencia se edita junto al intervalo. El pie explica el primer requisito que falta para guardar.

Administración mantiene el mismo tratamiento del encabezado abierto o cerrado. Crear equipo pertenece al contenido del país y eliminar país a su menú. Equipo presenta planificación únicamente cuando existe y conserva el detalle completo al abrir la persona.

## Pasada integral de composición

Las páginas operativas ocupan el ancho útil del shell. Se eliminan los máximos encadenados de 64/80 rem: las colecciones crecen con el viewport y las superficies de lectura conservan su propia medida. Las cabeceras agrupan identidad y acción desde tablet; los gutters son compartidos. Los tabs de línea usan únicamente el indicador de marca, sin un borde de botón alrededor del estado activo.

Registro presenta instrucciones y campos en columnas desde tablet, y una secuencia vertical en teléfono. El territorio precede a la actividad opcional. La ayuda, la causa del bloqueo y el CTA pertenecen al mismo formulario. La jornada activa reserva más espacio al trabajo y evidencias. Historial agrupa búsqueda, filtros progresivos y acciones; el cursor sigue siendo del servidor.

Administración utiliza países con equipos subordinados y dos columnas desde escritorio. Roles agrupa categorías en dos columnas; la condición de solo lectura aparece una vez y se conserva en la descripción accesible de cada permiso. Clientes separa identidad/acciones de ubicaciones desde 1024 px e incorpora búsqueda por nombre/código/ubicación y estado. País, equipo, cliente y rol validan con sus esquemas compartidos, muestran errores junto al campo y enfocan la corrección. No cambian las reglas del servidor.

`BrandMark` comparte el encuadre del JPEG oficial entre autenticación y shell; no se crea otro recurso ni otro sistema de tokens.

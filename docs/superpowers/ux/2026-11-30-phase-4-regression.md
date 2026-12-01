# Regresión de la fase 4 de IMADA

## Alcance verificado

- Jornada nativa con tres trabajos. Edición independiente del primero, pérdida de la respuesta tras la escritura, reintento con el mismo identificador, evidencia del primer trabajo, finalización y un único registro de historial. Verificación del contenido del PDF y rechazo de descarga por otra cuenta.
- Jornada nativa sin trabajos registrados, actividad vinculada al inicio, autenticación, activación y recuperación. Regresión de Agenda, Mes, Semana y Técnicos, filtros, permisos, administración, equipo y notificaciones.
- DDL aditiva, validación de referencias existentes, restricciones de propietario y territorio, y ensayo de transferencia con manifiesto sintético.

## Resultados

| Control | Estado | Evidencia |
| --- | --- | --- |
| Vitest | PASS | 564 aprobadas. Las 15 omitidas por defecto se ejecutaron por separado. |
| Integración aislada | PASS | 13 integraciones de MariaDB, 1 de historial compartido y 1 de bcrypt con Illuminate. |
| Playwright visible | PASS | 62 aprobadas en la regresión completa, 31 por motor. Tras el último ajuste de autorización de destinatarios, cuatro escenarios dirigidos en la compilación final volvieron a pasar. |
| Axe | PASS | 112 estados generales y 32 de editor y detalle a 320, 390, 820 y 1440 px, en claro y oscuro. En la segunda pasada específica, cero infracciones y cero desbordamientos de documento. |
| Responsive | PASS | 18 anchos desde 320 a 2560 px en la regresión general. Verificación específica del editor y detalle en cuatro anchos, dos temas y dos motores. |
| TypeScript, ESLint, Prisma validate y build | PASS | Build con Node 22.23.5. Todos los servicios de prueba en loopback. |
| Migración | PASS | DDL aplicada en MariaDB descartable. La segunda ejecución confirmó que no había migraciones pendientes. |
| Dry-run de transferencia | PASS | Manifiesto y digest sintéticos validados. El digest alterado fue rechazado. Se conservó el modo sin aplicación. |
| Preproducción | BLOCKED | La validación externa real, el corte de cuentas, la restauración productiva y el despliegue requieren autorización independiente. |

## Diagnóstico de la ejecución

Los recorridos iniciales detectaron nombres accesibles ambiguos en campos de selección y una regla de validación demasiado estricta para los identificadores de catálogo sembrados. Se corrigieron ambos casos. Glosas y evidencias se agrupan por trabajo en el PDF. El fallback RSC de la auditoría previa no se reprodujo utilizando el enlace visible de completado. El control de `performance.timeOrigin` confirma que esa navegación conserva el documento en los dos motores.

Una compilación intermedia regeneró los recursos Next mientras terminaba una pasada en el mismo directorio, y WebKit no pudo hidratar el formulario de login en los últimos casos. La compilación y verificación posterior se ejecutaron con directorios independientes. El resultado definitivo se registra por separado.

Axe detectó dos sentinelas accesibles sin nombre en el Sheet de Historial en WebKit. El etiquetado de foco existente se aplicó también a Sheet. Se comprobó el detalle nuevo con ambos temas y anchos de escritorio.

El filtro de Historial buscó la referencia del tercer trabajo y devolvió una sola fila con los tres trabajos en ambos motores. Las trazas finales de Playwright muestran tráfico exclusivamente en aplicación y almacenamiento locales, sin respuestas 5xx salvo el 503 inducido del caso de login y sin avisos RSC.

## Evidencias

- [Galería de fase 4](../../../../revision-fase-4-2026-11-30/index.html).
- Trazas y registros bajo `/tmp/imada-phase4`, directorio privado. Las evidencias incluyen capturas de datos sintéticos y PDFs renderizados.
- Se conservó el branch `codex/imada-refinamiento-definitivo` en `d81e219feea86ff7454b01e9e3eadd47306fec0d`. Índice vacío, cambios de fases anteriores presentes.

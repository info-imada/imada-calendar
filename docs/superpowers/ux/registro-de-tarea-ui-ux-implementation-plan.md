# Ejecución local — dirección C

## Alcance y decisiones

Base `96dd491`, rama `codex/registro-tarea-uiux-mobile-first`, checkout existente. La instrucción actual sustituye la regla histórica de trabajar en master. No push, merge, deploy, migraciones, seeds productivos ni backend. `next-env.d.ts` preexistente se conserva sin incluir en commits.

La especificación vinculante es la solicitud aprobada del responsable (siete fases). Componentes compartidos primero; módulos independientes se implementan en paralelo sin compartir archivos. Las verificaciones se registran con sus resultados reales.

## Registro de fases

| Fase | Alcance | Estado | Verificación |
|---|---|---|---|
|1|Tokens, componentes, formularios, estados|En curso|Pruebas de contrato nuevas fallan antes de implementación (6), 20 pasan|
|2|Shell/navegación/contexto|En curso|Se añade prueba de overlay Escape y persistencia sin remount|
|3|Calendario/agenda/actividades|En curso|Pendiente|
|4|Registro/historial/detalle/evidencias|En curso|Pendiente|
|5|Equipo/administración|En curso|Pendiente|
|6|Autenticación/estados/notificaciones|Pendiente|Pendiente|
|7|QA integrada visual/accesible/performance|Pendiente|Entorno sintético en preparación|

## Verificación

TypeScript, ESLint, Vitest/RTL, Playwright, build y diff-check. Escrituras solo mediante infraestructura tests/isolated existente con marcador y puertos comprobados. Capturas/logs fuera de Git en `/tmp/imada-uiux-qa`. Matriz de rutas y reporte final contienen cobertura real y limitaciones.

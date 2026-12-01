# Convivencia de IMADA y Control Horario

## Jornadas

El servidor comprueba la sesión, el estado activo y `worklog:create` para el país y el equipo seleccionados. El inicio persiste en `calendar_work_logs`, con una `activeKey` única por usuario. Un bloqueo del usuario serializa los inicios y otro de la actividad protege su vinculación. Una jornada abierta en PHP permanece disponible en el historial según los permisos. El editor de Registro consulta únicamente la jornada activa de IMADA.

La lectura usa el origen y su identificador. El historial consolidado y la exportación retienen una sola fila por jornada cuando existe una copia visible con el mismo `legacySource` y `legacyId`. Dos jornadas creadas de forma independiente conservan sus identificadores y su origen, aunque sus horarios coincidan. La exportación muestra el origen para distinguirlas. Sumar las duraciones de ambos sistemas puede contar dos veces el mismo tiempo transcurrido. Para obtener horas transcurridas consolidadas por técnico, se deben unir los tramos solapados. Para atribuir una misma tarea a un único origen, se necesita una relación explícita entre los registros.

`CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false` bloquea las mutaciones de jornadas y adjuntos PHP. Las jornadas nuevas producen eventos propios de IMADA. La propiedad PHP del correo histórico sigue configurándose con `CONTROL_HORARIO_COMPLETION_EMAIL_OWNER=php`.

## Credenciales

La autoridad histórica y los roles se mantienen. En la primera configuración, el enlace se envía a la dirección de la cuenta después de verificar la coincidencia de correo y de identificador con la identidad activa de PHP. El grant dura 20 minutos, se almacena como digest, se vincula a la versión de la credencial y se consume al guardar la contraseña. La respuesta de solicitud es uniforme y existe un intervalo mínimo entre envíos por cuenta.

La migración `20261201100000_independent_imada_credentials` añade `independentSince`, un marcador nullable en `calendar_user_credentials`. Solo el establecimiento verificado lo activa. Desde ese momento, el login y las sesiones de IMADA se vinculan a la credencial local. Su cambio o recuperación invalida las sesiones anteriores de IMADA. Si un administrador cambia o retira el vínculo de una cuenta suspendida, la operación auditada invalida el marcador, la sesión de IMADA y los enlaces pendientes. PHP conserva sus propias contraseñas y sesiones durante todos estos flujos.

Aplica la migración antes de desplegar el código que lee la columna. Si es necesario corregir la versión, despliega un parche que conserve la selección de la credencial local. Un binario anterior al marcador podría volver a aceptar la credencial PHP para cuentas que ya hayan configurado la de IMADA.

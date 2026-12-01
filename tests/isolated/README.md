# Pruebas aisladas de Registro de Tarea

Estas pruebas usan exclusivamente datos sintéticos. Nunca uses `.env`, una URL remota ni una base compartida con usuarios reales para ejecutar escrituras.

## Destino permitido

- MariaDB 11.4 en `127.0.0.1:33317`, esquema `imada_qa_disposable`, usuario `fixture`.
- Contenedor propio con etiqueta Docker `purpose=calendar-synthetic-qa` y marcador de esquema `calendar-isolated-qa-v1`.
- Almacenamiento S3 sintético en `127.0.0.1:39317`, bucket `fixture`, contenedor propio con la misma etiqueta.
- Aplicación Next servida en `127.0.0.1:39261`. La prueba de recuperación usa exclusivamente el proveedor HTTP sintético de Playwright en `127.0.0.1:39318` y destinatarios `@example.invalid`.

`environment.sh` sobreescribe todas las URLs de base y almacenamiento en el proceso de prueba. `imada-isolated.integration.test.ts` y el E2E abortan si las URLs, el marcador o las variables de opt-in no coinciden. `prepare.sh` comprueba etiqueta, puerto y salud del contenedor **antes** de ejecutar migraciones Calendar. Se usa solo la primera vez en un esquema vacío; no es un reset y no debe repetirse sobre un esquema con datos.

```bash
# Ejecutar exclusivamente después de inspeccionar el contenedor de prueba.
docker inspect --format '{{.Id}} {{index .Config.Labels "purpose"}} {{json .HostConfig.PortBindings}}' imada-qa-disposable imada-qa-objects
source tests/isolated/environment.sh
export IMADA_ISOLATED_DATABASE_QA=1
pnpm exec vitest run src/lib/database/imada-isolated.integration.test.ts
```

Para la prueba bidireccional de hash se instala `illuminate/hashing:12.19.3` en un directorio temporal y se ejecuta `BcryptHasher` en un contenedor PHP sin red. Esto demuestra compatibilidad con ese componente y configuración sintéticos; **no** confirma la configuración efectiva del PHP desplegado.

```bash
bash tests/isolated/laravel-bcrypt.sh
```

Para E2E, comprueba primero que el bucket sintético existe y que el servidor local apunta solo al esquema anterior. Arranca Next con `CONTROL_HORARIO_WORK_LOG_WRITES_ENABLED=false`, `R2_ENDPOINT=http://127.0.0.1:39317`, `RESEND_API_KEY=synthetic-qa-key`, `RESEND_FROM_EMAIL=calendar@example.invalid`, `RESEND_TEST_BASE_URL=http://127.0.0.1:39318` e `IMADA_ISOLATED_EMAIL_QA=1` únicamente en ese proceso, después de cargar `environment.sh`. Deja el contrato de escritura de contraseñas PHP deshabilitado. El transporte rechaza cualquier URL, host, puerto o base de datos distintos de los fijados para QA y nunca recurre a Resend real.

```bash
source tests/isolated/environment.sh
export E2E_BASE_URL="$NEXTAUTH_URL"
export IMADA_ISOLATED_BROWSER_QA=1 IMADA_ISOLATED_STORAGE_QA=1 IMADA_ISOLATED_EMAIL_QA=1
export RESEND_API_KEY=synthetic-qa-key RESEND_TEST_BASE_URL=http://127.0.0.1:39318
pnpm exec playwright test
```

Las pruebas dejan filas y objetos sintéticos para diagnóstico. El contenedor y esquema son desechables, pero no borres ni reinicies servicios antes de verificar su identidad y que ningún otro trabajo los use. El S3 sintético valida presign, PUT, HEAD, confirmación y descarga con la implementación S3; la compatibilidad específica con Cloudflare R2 sigue siendo un preflight externo.

## Galería de correos sin envío

`pnpm exec tsx --conditions=react-server tests/isolated/render-email-fixtures.ts /tmp/imada-email-review`

Renderiza 16 variantes HTML/plain text con identidades `@example.invalid`; no abre conexiones de base ni envía correo. Las imágenes de revisión usan el recurso oficial en data URI; el transporte Resend real usa CID con un adjunto inline del mismo recurso y URL HTTPS como fallback. La aceptación de Resend no demuestra entrega en el buzón.

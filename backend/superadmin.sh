#!/usr/bin/env bash
set -eu
read -r -p "Usuario del superadministrador: " MOKE_SUPER_USER
read -r -s -p "Contraseña (mínimo 12 caracteres): " MOKE_SUPER_PASSWORD
printf '\n'
read -r -s -p "Repite la contraseña: " confirmation
printf '\n'
if [[ "$confirmation" != "$MOKE_SUPER_PASSWORD" || -z "$MOKE_SUPER_USER" ]]; then
    echo "Revisa el usuario y la confirmación." >&2
    exit 1
fi
export MOKE_SUPER_USER MOKE_SUPER_PASSWORD
node <<'JS'
const { readConfig } = require("./backend/config");
const { openDatabase } = require("./backend/infrastructure/database");
(async () => {
    const { orm } = await openDatabase({ ...readConfig(), requireNewOwner: true });
    await orm.close(true);
    console.log("Superadministrador creado. Inicia sesión en Moke.");
})().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
JS

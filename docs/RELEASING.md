# Publicar una versión

## 1. Preparar

1. Sube la versión en `app/package.json` (`version`) y en `app/android/app/build.gradle` (`versionCode` +1 y `versionName`).
2. Actualiza `RELEASE_NOTES.md`.

## 2. Compilar

Desde `app/`:

```bash
node tools/build-release.mjs
```

El script deja en `release-assets/` los archivos con sus nombres fijos: `TOTEM-Setup.exe`, `TOTEM-Portable.exe`, `TOTEM.apk`, `TOTEM.html` y `totem-extension.zip`. Los enlaces de descarga de la app (`…/releases/latest/download/<archivo>`) dependen de esos nombres, así que no los cambies.

## 3. Publicar

1. Haz commit y `git push`.
2. En GitHub, ve a **Releases → Draft a new release**.
3. En **Tag**, crea `vX.Y.Z`; el título es `TOTEM vX.Y.Z`.
4. Pega `RELEASE_NOTES.md` como descripción.
5. Arrastra los cinco archivos de `release-assets/` y pulsa **Publish release**.

## Clave de firma de Android

- Las APK se firman con la clave `app/android/totem-release.jks`. Su contraseña está en `app/android/keystore.properties`.
- **Ninguno de los dos archivos se sube al repositorio.** Guárdalos en un lugar seguro, con una copia de seguridad.
- Sin esa clave no se pueden publicar actualizaciones que se instalen encima de la versión anterior, ni en Google Play.

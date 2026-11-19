// Configuración pública de TOTEM.

/** Funciones activas en esta versión. La Manada vuelve cuando haya un servidor propio (ver docs). */
export const FEATURES = { pack: false } as const;

/**
 * Repositorio público en GitHub («usuario/repositorio»).
 * Para un fork, cámbialo con: node tools/set-github-user.mjs <usuario>
 */
export const GITHUB_REPO = 'roberto-cabrera/totem';

export const SOURCE_URL = `https://github.com/${GITHUB_REPO}`;
export const RELEASES_URL = `${SOURCE_URL}/releases/latest`;

/** Nombres fijos de los archivos de cada versión: así el enlace «latest» no cambia nunca. */
export const ASSETS = {
  windows: 'TOTEM-Setup.exe',
  portable: 'TOTEM-Portable.exe',
  android: 'TOTEM.apk',
  extension: 'totem-extension.zip',
} as const;

export const downloadUrl = (file: string) => `${RELEASES_URL}/download/${file}`;

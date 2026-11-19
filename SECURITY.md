# Security Policy

## Supported versions

Only the [latest release](https://github.com/roberto-cabrera/totem/releases/latest) receives security fixes.

## Reporting a vulnerability

Please **don't open a public issue** for security problems.

Report them privately through GitHub: **Security → Report a vulnerability** in this repository ([private vulnerability reporting](https://github.com/roberto-cabrera/totem/security/advisories/new)).

Include:

- what you found and where (file, platform, version);
- steps to reproduce it;
- the impact you think it has.

You'll get an answer as soon as possible. Once a fix is released, you'll be credited in the release notes if you want.

## Scope

TOTEM runs entirely on the user's device and has no servers. The most relevant areas are:

- the Android native plugin (`app/android/app/src/main/java/app/totem/estudio/`);
- the Windows process (`app/electron/`);
- the browser extension (`extension/`).

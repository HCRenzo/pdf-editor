# Editor de PDF

[![CI](https://github.com/HCRenzo/pdf-editor/actions/workflows/ci.yml/badge.svg)](https://github.com/HCRenzo/pdf-editor/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](package.json)

Plataforma **local** para editar PDFs: convierte archivos Word (`.doc`/`.docx`)
a PDF, reordena páginas arrastrando y soltando, agrega páginas desde otro
PDF/Word y quita páginas — todo corriendo en tu propia máquina.

![Captura del editor](docs/screenshot.png)

## Por qué es "local"

Toda la edición (reordenar, agregar, quitar páginas, exportar) sucede **en
tu navegador** con [`pdf-lib`](https://github.com/Hopding/pdf-lib) y
[`pdf.js`](https://mozilla.github.io/pdf.js/) — ningún PDF se sube a un
servidor externo. El único componente de servidor es un backend local
mínimo que existe por una razón muy concreta: convertir `.doc`/`.docx` a PDF
requiere un motor de renderizado de Word, y la forma más fiable de tenerlo
localmente es invocando LibreOffice en modo headless.

## Arquitectura

Monorepo con npm workspaces:

- **[`apps/web`](apps/web)** — React + TypeScript + Vite + Tailwind. La app
  cliente: importar, previsualizar, reordenar, agregar/quitar páginas y
  exportar.
- **[`apps/server`](apps/server)** — Express local mínimo, usado
  *únicamente* para convertir `.doc`/`.docx` a PDF invocando LibreOffice en
  modo headless (`soffice --headless --convert-to pdf`). Los archivos se
  escriben en un directorio temporal y se borran inmediatamente después de
  convertir.
- **[`packages/shared`](packages/shared)** — tipos y contrato de API
  compartidos entre el frontend y el backend.

## Requisitos

- Node.js 20 o superior
- [LibreOffice](https://www.libreoffice.org/) instalado — solo necesario si
  vas a convertir archivos Word a PDF (abrir/editar PDFs no lo requiere):

  | Sistema | Cómo instalarlo |
  |---|---|
  | macOS | `brew install --cask libreoffice` |
  | Windows | Descárgalo desde [libreoffice.org/download](https://www.libreoffice.org/download/download/) e instálalo con las opciones por defecto |
  | Linux (Debian/Ubuntu) | `sudo apt install libreoffice` |
  | Linux (otras distros) | usa el gestor de paquetes de tu distribución, o el [paquete oficial](https://www.libreoffice.org/download/download/) |

  Si `soffice` no está en el `PATH` del sistema, podés indicar la ruta
  exacta con la variable de entorno `SOFFICE_BIN` al levantar el servidor.

## Uso

```bash
npm install
npm run dev
```

Esto levanta el backend en `http://localhost:3001` y el frontend en
`http://localhost:5173` (con proxy de `/api` hacia el backend). Si el
puerto 5173 está ocupado, Vite elige automáticamente el siguiente
disponible.

## Flujo

1. Arrastra o selecciona un `.pdf`, `.doc` o `.docx` para abrirlo.
2. Reordena páginas arrastrando las miniaturas.
3. **+ Agregar hojas**: suma páginas de uno o varios PDF/Word (podés
   seleccionar varios archivos a la vez) al final del documento. Cada
   miniatura muestra de qué archivo original proviene.
4. **⟳ Rotar seleccionadas**: gira 90° las páginas marcadas con el
   checkbox.
5. **Quitar seleccionadas**: marca páginas con el checkbox (o usa la ✕ de
   cada miniatura) y elimínalas.
6. **Descargar PDF**: exporta el resultado final.

Todas las acciones viven en una barra lateral fija (sticky), así siguen a
mano aunque tengas muchas páginas y hayas hecho scroll hacia abajo.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Levanta backend y frontend en modo desarrollo |
| `npm run build` | Compila ambos workspaces para producción |
| `npm run typecheck` | Verifica tipos de TypeScript en todo el monorepo |
| `npm run lint` | Corre ESLint sobre el frontend |

## Licencia

[MIT](LICENSE)

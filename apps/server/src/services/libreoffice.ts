import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

const INSTALL_HINTS: Record<string, string> = {
  darwin: "brew install --cask libreoffice",
  linux: "sudo apt install libreoffice  (o el gestor de paquetes de tu distribución)",
  win32: "Descárgalo desde https://www.libreoffice.org/download/download/ e instálalo con las opciones por defecto",
};

export class LibreOfficeNotFoundError extends Error {
  constructor() {
    const hint = INSTALL_HINTS[os.platform()] ?? "https://www.libreoffice.org/download/download/";
    super(`No se encontró LibreOffice (soffice) instalado. Instálalo con: ${hint}`);
    this.name = "LibreOfficeNotFoundError";
  }
}

export class ConversionTimeoutError extends Error {
  constructor() {
    super("La conversión con LibreOffice superó el tiempo límite.");
    this.name = "ConversionTimeoutError";
  }
}

export class ConversionFailedError extends Error {
  constructor(detail: string) {
    super(`La conversión con LibreOffice falló: ${detail}`);
    this.name = "ConversionFailedError";
  }
}

const SOFFICE_CANDIDATES = [
  process.env.SOFFICE_BIN,
  // PATH lookups: Windows needs the .exe extension since we spawn without a shell.
  os.platform() === "win32" ? "soffice.exe" : "soffice",
  // macOS
  "/Applications/LibreOffice.app/Contents/MacOS/soffice",
  // Linux (common distro locations)
  "/usr/bin/soffice",
  "/usr/lib/libreoffice/program/soffice",
  "/snap/bin/libreoffice",
  // Windows default install locations
  "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
  "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
].filter((candidate): candidate is string => Boolean(candidate));

let cachedBinary: string | undefined;

function binaryExists(bin: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = spawn(bin, ["--version"], { stdio: "ignore" });
    probe.on("error", () => resolve(false));
    probe.on("exit", (code) => resolve(code === 0));
  });
}

async function resolveSofficeBinary(): Promise<string> {
  if (cachedBinary) return cachedBinary;

  for (const candidate of SOFFICE_CANDIDATES) {
    if (await binaryExists(candidate)) {
      cachedBinary = candidate;
      return candidate;
    }
  }
  throw new LibreOfficeNotFoundError();
}

/**
 * Converts a document at `inputPath` to PDF using LibreOffice headless mode.
 * Returns the path of the generated PDF inside `outDir`.
 */
export async function convertToPdf(
  inputPath: string,
  outDir: string,
  timeoutMs = 60_000
): Promise<string> {
  const binary = await resolveSofficeBinary();

  await new Promise<void>((resolve, reject) => {
    const child = spawn(binary, [
      "--headless",
      "--norestore",
      "--convert-to",
      "pdf",
      "--outdir",
      outDir,
      inputPath,
    ]);

    let stderr = "";
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new ConversionTimeoutError());
    }, timeoutMs);

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new ConversionFailedError(stderr.trim() || `código de salida ${code}`));
    });
  });

  const base = path.basename(inputPath, path.extname(inputPath));
  return path.join(outDir, `${base}.pdf`);
}

import { convertDocxToPdf } from "./api";

const WORD_EXTENSIONS = new Set(["doc", "docx"]);

/**
 * Returns PDF bytes for any supported input file. PDFs are read as-is;
 * Word documents are converted server-side via LibreOffice.
 */
export async function resolveToPdfBytes(file: File): Promise<Uint8Array> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (ext === "pdf") {
    return new Uint8Array(await file.arrayBuffer());
  }

  if (WORD_EXTENSIONS.has(ext)) {
    return convertDocxToPdf(file);
  }

  throw new Error("Formato no soportado. Usa un archivo .pdf, .doc o .docx.");
}

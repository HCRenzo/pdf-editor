import { API_ROUTES, type ConvertErrorBody } from "@pdf-editor/shared";

export async function convertDocxToPdf(file: File): Promise<Uint8Array> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(API_ROUTES.convert, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ConvertErrorBody | null;
    throw new Error(body?.error ?? `Error al convertir el archivo (HTTP ${response.status}).`);
  }

  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
}

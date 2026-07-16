import { Router } from "express";
import path from "node:path";
import { writeFile, readFile } from "node:fs/promises";
import type { ConvertErrorBody } from "@pdf-editor/shared";
import { API_ROUTES } from "@pdf-editor/shared";
import { uploadDocx } from "../middleware/upload.js";
import { withTempDir } from "../lib/tempWorkspace.js";
import {
  convertToPdf,
  LibreOfficeNotFoundError,
  ConversionTimeoutError,
  ConversionFailedError,
} from "../services/libreoffice.js";

export const convertRouter = Router();

convertRouter.post(API_ROUTES.convert, uploadDocx.single("file"), async (req, res) => {
  if (!req.file) {
    const body: ConvertErrorBody = { error: "No se recibió ningún archivo." };
    res.status(400).json(body);
    return;
  }

  try {
    const pdfBytes = await withTempDir(async (dir) => {
      const ext = path.extname(req.file!.originalname) || ".docx";
      const inputPath = path.join(dir, `input${ext}`);
      await writeFile(inputPath, req.file!.buffer);
      const outputPath = await convertToPdf(inputPath, dir);
      return readFile(outputPath);
    });

    res.setHeader("Content-Type", "application/pdf");
    res.send(pdfBytes);
  } catch (err) {
    const status =
      err instanceof LibreOfficeNotFoundError
        ? 503
        : err instanceof ConversionTimeoutError
          ? 504
          : err instanceof ConversionFailedError
            ? 422
            : 500;
    const body: ConvertErrorBody = {
      error: err instanceof Error ? err.message : "Error desconocido durante la conversión.",
    };
    res.status(status).json(body);
  }
});

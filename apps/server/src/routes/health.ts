import { Router } from "express";
import { API_ROUTES } from "@pdf-editor/shared";

export const healthRouter = Router();

healthRouter.get(API_ROUTES.health, (_req, res) => {
  res.json({ status: "ok" });
});

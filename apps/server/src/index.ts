import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { convertRouter } from "./routes/convert.js";
import { healthRouter } from "./routes/health.js";

const app = express();
const port = Number(process.env.PORT ?? 3001);

// This server only ever runs on localhost for local document conversion,
// so CORS is scoped to local dev origins rather than left wide open.
app.use(cors({ origin: /^http:\/\/localhost:\d+$/ }));

app.use(healthRouter);
app.use(convertRouter);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : "Error interno del servidor.";
  res.status(400).json({ error: message });
});

app.listen(port, () => {
  console.log(`[server] escuchando en http://localhost:${port}`);
});

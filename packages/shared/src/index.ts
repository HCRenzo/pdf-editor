export const CONVERTIBLE_EXTENSIONS = ["doc", "docx"] as const;
export type ConvertibleExtension = (typeof CONVERTIBLE_EXTENSIONS)[number];

export interface ConvertErrorBody {
  error: string;
  detail?: string;
}

export const API_ROUTES = {
  convert: "/api/convert",
  health: "/api/health",
} as const;

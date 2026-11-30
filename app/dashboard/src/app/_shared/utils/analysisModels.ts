export const ANALYSIS_MODELS = [
  { id: "gpt-6-luna", provider: "OpenAI" },
  { id: "gemini-3.1-flash-lite", provider: "Google" },
  { id: "gemini-2.5-flash", provider: "Google" },
  { id: "gemini-2.5-pro", provider: "Google" },
  { id: "gemini-2.5-flash-lite", provider: "Google" },
  { id: "gpt-4o", provider: "OpenAI" },
  { id: "gpt-4o-mini", provider: "OpenAI" },
  { id: "gpt-4-turbo", provider: "OpenAI" },
];
export const DEFAULT_ANALYSIS_MODEL = ANALYSIS_MODELS[0].id;

export function analysisProvider(model: string) {
  return model.startsWith("gemini") ? "Google" : "OpenAI";
}

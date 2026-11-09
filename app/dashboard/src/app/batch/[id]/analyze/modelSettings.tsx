"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { analysisProvider, DEFAULT_ANALYSIS_MODEL } from "@/app/_shared/utils/analysisModels";

function useSettings() {
  const [model, setModel] = useState(DEFAULT_ANALYSIS_MODEL);
  const [keys, setKeys] = useState({ OpenAI: "", Google: "" });
  const provider = analysisProvider(model);
  return {
    model, setModel, provider, apiKey: keys[provider],
    setApiKey: (value: string) => setKeys((previous) => ({ ...previous, [provider]: value })),
  };
}

const SettingsContext = createContext<ReturnType<typeof useSettings> | null>(null);

export function AnalysisModelProvider({ children }: { children: ReactNode }) {
  const settings = useSettings();
  return <SettingsContext.Provider value={settings}>{children}</SettingsContext.Provider>;
}

export function useAnalysisModel() {
  const shared = useContext(SettingsContext);
  const local = useSettings();
  return shared ?? local;
}

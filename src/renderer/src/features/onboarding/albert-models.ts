import type { CustomProviderModel, DetectedModel } from "@openbot/contracts/ipc";

// Ordre de préférence du modèle par défaut : appels d'outils fiables d'abord.
// ponytail: liste figée ; le catalogue Albert change souvent, le premier modèle de conversation sert de repli.
const PREFERRED = ["gpt-oss-120b", "gemma-4-31b-it", "mistral-medium-3-5", "ministral-3-8b-instruct-2512"];
const NOT_CHAT = /embed|rerank|whisper|ocr|bge|audio|speech/iu;

export function albertChatModels(models: readonly DetectedModel[]): CustomProviderModel[] {
  return models
    .filter((model) => !NOT_CHAT.test(model.id))
    .map((model) => ({
      id: model.id,
      name: model.id,
      ...(model.contextWindow ? { contextWindow: model.contextWindow } : {}),
      ...(model.maxOutput ? { maxOutput: model.maxOutput } : {}),
      ...(model.reasoningEfforts ? { reasoningEfforts: model.reasoningEfforts } : {}),
      ...(model.inputs ? { inputs: model.inputs } : {}),
    }));
}

export function albertDefaultModel(models: readonly CustomProviderModel[]): string | null {
  for (const id of PREFERRED) if (models.some((model) => model.id === id)) return id;
  return models[0]?.id ?? null;
}

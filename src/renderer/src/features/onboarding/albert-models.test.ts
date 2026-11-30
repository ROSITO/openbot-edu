import { describe, expect, it } from "vitest";
import { albertChatModels, albertDefaultModel } from "./albert-models";

describe("Albert models", () => {
  it("keeps chat models and prefers gpt-oss-120b", () => {
    const models = albertChatModels([
      { id: "bge-m3" },
      { id: "whisper-large-v3" },
      { id: "lightonocr-2-1b" },
      { id: "ministral-3-8b-instruct-2512", contextWindow: 262144 },
      { id: "gpt-oss-120b" },
    ]);
    expect(models.map((model) => model.id)).toEqual(["ministral-3-8b-instruct-2512", "gpt-oss-120b"]);
    expect(models[0]?.contextWindow).toBe(262144);
    expect(albertDefaultModel(models)).toBe("gpt-oss-120b");
  });

  it("falls back to the first chat model, or none", () => {
    expect(albertDefaultModel([{ id: "nouveau-modele", name: "nouveau-modele" }])).toBe("nouveau-modele");
    expect(albertDefaultModel([])).toBeNull();
  });
});

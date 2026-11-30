import { AGENT_PROVIDERS, type AgentProviderId } from "@openbot/contracts/agent-providers";

/** Édition locale (Éducation) : aucun compte, aucun service central, fournisseurs « souverains » seulement. */
export const LOCAL_EDITION = true;

/**
 * Fournisseurs allumés par défaut :
 * - OpenCode, seulement pour les points d'accès enregistrés (Albert) ; ses modèles gratuits sont retirés ;
 * - Mistral (Vibe), avec un compte Le Chat, dont Emmy au CNRS ;
 * - ChatGPT (Codex) et Claude, pour les abonnements Pro ou Team d'un établissement.
 */
const LOCAL_PROVIDERS: readonly AgentProviderId[] = ["mistral", "opencode", "claude", "codex"];

export const LOCAL_DEFAULT_OFF: AgentProviderId[] = AGENT_PROVIDERS.filter((id) => !LOCAL_PROVIDERS.includes(id));

/** Fournisseur OpenCode du point d'accès Albert, enregistré par l'écran de clé au premier lancement. */
export const ALBERT_PROVIDER_ID = "albert";

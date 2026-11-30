import { AppLogo } from "@openbot/brand";
import { composedCustomModelId, LOCAL_SERVER_ID } from "@openbot/contracts/ipc";
import { Button, Input } from "@openbot/ui";
import { ALBERT_BASE_URL } from "@openbot/ui/features/custom-providers/custom-provider-presets";
import { useText } from "@openbot/ui/text";
import { createSignal, Show } from "solid-js";
import { usePlatform } from "../../platform";
import { useServerSelection } from "../servers/server-selection";
import { albertChatModels, albertDefaultModel } from "./albert-models";
import { useSetup } from "./onboarding-context";

const ALBERT_ID = "albert";
const KEY_PLACEHOLDER = "sk-…";
const VM_SERVER_NAME = "Machine virtuelle";

/** En mode VM, le serveur de cet ordinateur qui tourne dans la VM (créé au premier passage), sinon le serveur local. */
async function agentServerId(localVm: boolean): Promise<string> {
  if (!localVm) return LOCAL_SERVER_ID;
  const existing = (await window.openbot.servers.list()).find((server) => server.thisComputer);
  return existing?.id ?? (await window.openbot.localServers.create(VM_SERVER_NAME)).id;
}

/** Premier lancement de l'édition locale : la clé Albert, puis directement la création d'agent. */
export function AlbertKeyStep() {
  const { t } = useText();
  const platform = usePlatform();
  const setup = useSetup();
  const selection = useServerSelection();
  const [key, setKey] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");

  async function submit(): Promise<void> {
    const apiKey = key().trim();
    if (!apiKey || busy()) return;
    setBusy(true);
    setError("");
    try {
      const serverId = await agentServerId(platform.appInfo()?.localVm === true);
      const discover = () =>
        window.openbot.providerDetection
          .discoverModels({ baseUrl: ALBERT_BASE_URL, apiKey, headers: [] }, serverId)
          .catch(() => null);
      let found = await discover();
      // Un serveur de la VM tout juste créé ne répond pas encore : on réessaie avant de dire que la clé est refusée.
      for (let attempt = 0; !found && serverId !== LOCAL_SERVER_ID && attempt < 5; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        found = await discover();
      }
      const models = albertChatModels(found?.models ?? []);
      const model = albertDefaultModel(models);
      if (!model) {
        setError(t("onboarding.albert.rejected"));
        return;
      }
      const input = { id: ALBERT_ID, name: "Albert", baseUrl: ALBERT_BASE_URL, models, harness: "opencode" as const };
      if (serverId === LOCAL_SERVER_ID) {
        const saved = await window.openbot.customProviders.list();
        if (saved.some((provider) => provider.id === ALBERT_ID)) {
          await window.openbot.customProviders.delete({ id: ALBERT_ID });
        }
        await window.openbot.customProviders.save({ ...input, apiKey, headers: [] });
      } else {
        const admin = window.openbot.providerAdmin;
        const saved = await admin.listCustomProviders(serverId);
        if (saved.some((provider) => provider.id === ALBERT_ID))
          await admin.deleteCustomProvider({ id: ALBERT_ID }, serverId);
        await admin.saveCustomProvider({ ...input, apiKey, headers: [] }, serverId);
        await selection.selectServer(serverId, false);
      }
      await setup.saveSetup("opencode", composedCustomModelId(ALBERT_ID, model));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("onboarding.albert.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main class="account-login-screen">
      <div class="account-login-shell">
        <header class="account-login-brand-lockup">
          <AppLogo
            variant={platform.appInfo()?.variant ?? "production"}
            animation="blink"
            interactive
            class="account-login-logo"
          />
        </header>
        <section class="account-login" aria-labelledby="albert-key-title" aria-describedby="albert-key-description">
          <h1 id="albert-key-title" class="account-login-title">
            {t("onboarding.albert.title")}
          </h1>
          <p id="albert-key-description" class="account-login-description">
            {t("onboarding.albert.description")}
          </p>
          <form
            class="account-login-form"
            aria-busy={busy() ? "true" : "false"}
            novalidate
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label class="sr-only" for="albert-key">
              {t("onboarding.albert.label")}
            </label>
            <div class={`account-login-email-field t-input-wrap${error() ? " is-error" : ""}`}>
              <Input
                class={`t-input${error() ? " is-error" : ""}`}
                id="albert-key"
                type="password"
                autocomplete="off"
                spellcheck={false}
                placeholder={KEY_PLACEHOLDER}
                value={key()}
                autofocus
                aria-invalid={error() ? "true" : undefined}
                onValueChange={setKey}
              />
            </div>
            <Show when={error()}>
              <p class="account-login-error" role="alert">
                {error()}
              </p>
            </Show>
            <Button
              variant="default"
              type="submit"
              class="account-login-primary"
              disabled={!key().trim()}
              loading={busy()}
              loadingLabel={t("onboarding.albert.checking")}
            >
              {t("onboarding.albert.submit")}
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}

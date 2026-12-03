import { SUBAGENT_RUN_STATES, type SubagentRun, type SubagentRunState } from "@openbot/contracts/ipc";
import type { AppTextKey } from "@openbot/i18n";
import { Button } from "@openbot/ui";
import type { AgentProfile } from "@openbot/ui/data";
import { AgentAvatar } from "@openbot/ui/features/agents/AgentAvatar";
import { PageHeader, type PageHeaderFrame } from "@openbot/ui/features/window/PageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@openbot/ui/select";
import { useText } from "@openbot/ui/text";
import { createUniqueId, For, Show } from "solid-js";

const COLUMN_TITLES: Record<SubagentRunState, AppTextKey> = {
  todo: "conversation.subagents.column.todo",
  running: "conversation.subagents.column.running",
  done: "conversation.subagents.column.done",
  failed: "conversation.subagents.column.failed",
};

export interface SubagentBoardProps {
  hostName: string;
  onBack?: (() => void) | undefined;
  frame?: PageHeaderFrame | undefined;
  agents: readonly AgentProfile[];
  /** null while the first list loads. */
  runs: readonly SubagentRun[] | null;
  callerId: string | null;
  onCallerChange: (agentId: string | null) => void;
  onStop: (runId: string) => void;
  onShowTasks: () => void;
  /** Current time in ms, so elapsed times tick with each refresh. */
  now: number;
}

/** Kanban of the tasks agents gave to temporary sub-agents. */
export function SubagentBoard(props: SubagentBoardProps) {
  const { t } = useText();
  const headingId = createUniqueId();
  const callers = () => {
    const ids = new Set(props.runs?.map((run) => run.callerAgentId));
    return props.agents.filter((agent) => ids.has(agent.id));
  };
  const callerLabel = (id: string) =>
    props.agents.find((agent) => agent.id === id)?.name ?? t("conversation.subagents.allAgents");
  const shown = () => (props.runs ?? []).filter((run) => !props.callerId || run.callerAgentId === props.callerId);
  const column = (state: SubagentRunState) =>
    shown()
      .filter((run) => run.state === state)
      // Newest first in finished columns, oldest first in open ones.
      .sort((a, b) =>
        state === "done" || state === "failed"
          ? (b.finishedAt ?? "").localeCompare(a.finishedAt ?? "")
          : a.createdAt.localeCompare(b.createdAt),
      );
  return (
    <section class="subagent-board" aria-labelledby={headingId}>
      <PageHeader
        class="subagent-board-header"
        title={t("conversation.subagents.title")}
        hostName={props.hostName}
        headingId={headingId}
        onBack={props.onBack}
        frame={props.frame}
      >
        <div class="subagent-board-actions">
          <Show when={callers().length > 1}>
            <Select<string>
              class="subagent-board-filter"
              options={["", ...callers().map((agent) => agent.id)]}
              value={props.callerId ?? ""}
              onChange={(value) => props.onCallerChange(value || null)}
              placement="bottom-end"
              sameWidth={false}
              itemComponent={(itemProps) => (
                <SelectItem item={itemProps.item}>{callerLabel(itemProps.item.rawValue)}</SelectItem>
              )}
            >
              <SelectTrigger size="sm" aria-label={t("conversation.subagents.filter")}>
                <SelectValue<string>>{(state) => callerLabel(state.selectedOption())}</SelectValue>
              </SelectTrigger>
              <SelectContent />
            </Select>
          </Show>
          <Button type="button" variant="outline" size="xs" onClick={() => props.onShowTasks()}>
            {t("conversation.subagents.backToTasks")}
          </Button>
        </div>
      </PageHeader>
      <Show when={props.runs !== null && shown().length === 0}>
        <p class="subagent-board-empty">{t("conversation.subagents.empty")}</p>
      </Show>
      <div class="subagent-board-columns">
        <For each={SUBAGENT_RUN_STATES}>
          {(state) => (
            <section class="subagent-board-column" data-state={state} aria-label={t(COLUMN_TITLES[state])}>
              <h3 class="subagent-board-column-title">
                {t(COLUMN_TITLES[state])}
                <span class="subagent-board-count">{column(state).length}</span>
              </h3>
              <div class="subagent-board-cards">
                <For
                  each={column(state)}
                  fallback={<p class="subagent-board-none">{t("conversation.subagents.emptyColumn")}</p>}
                >
                  {(run) => (
                    <SubagentCard
                      run={run}
                      caller={props.agents.find((agent) => agent.id === run.callerAgentId)}
                      now={props.now}
                      onStop={() => props.onStop(run.id)}
                    />
                  )}
                </For>
              </div>
            </section>
          )}
        </For>
      </div>
    </section>
  );
}

function SubagentCard(props: { run: SubagentRun; caller: AgentProfile | undefined; now: number; onStop: () => void }) {
  const { t } = useText();
  const open = () => props.run.state === "todo" || props.run.state === "running";
  const elapsed = () => {
    const start = Date.parse(props.run.startedAt ?? props.run.createdAt);
    const end = props.run.finishedAt ? Date.parse(props.run.finishedAt) : props.now;
    return formatElapsed(end - start);
  };
  const outcome = () => props.run.result ?? props.run.error;
  return (
    <article class="subagent-card" data-state={props.run.state}>
      <header class="subagent-card-head">
        <span class="subagent-card-name" title={props.run.name}>
          {props.run.name}
        </span>
        <span class="subagent-card-time">{elapsed()}</span>
      </header>
      <Show when={props.caller}>
        {(caller) => (
          <span class="subagent-card-caller">
            <AgentAvatar agent={caller()} class="tasks-page-avatar" />
            {t("conversation.subagents.startedBy", { name: caller().name })}
          </span>
        )}
      </Show>
      <Show when={outcome()} fallback={<p class="subagent-card-preview">{props.run.task}</p>}>
        {(text) => <p class="subagent-card-preview">{text()}</p>}
      </Show>
      <Show when={props.run.toolsUsed}>
        {(tools) => (
          <Show
            when={tools().length > 0}
            fallback={
              <p class="subagent-card-tools" data-unchecked="true">
                {t("conversation.subagents.noTools")}
              </p>
            }
          >
            <p class="subagent-card-tools" title={tools().join(", ")}>
              {t("conversation.subagents.tools", {
                tools: tools().join(", "),
                count: props.run.toolCalls ?? tools().length,
              })}
            </p>
          </Show>
        )}
      </Show>
      <details class="subagent-card-details">
        <summary>{t("conversation.subagents.task")}</summary>
        <p>{props.run.task}</p>
        <Show when={outcome()}>
          {(text) => (
            <>
              <h4>{t(props.run.result ? "conversation.subagents.result" : "conversation.subagents.error")}</h4>
              <p>{text()}</p>
            </>
          )}
        </Show>
      </details>
      <Show when={open()}>
        <footer class="subagent-card-foot">
          <span class="subagent-card-deadline">
            {t("conversation.subagents.deadline", {
              time: new Date(props.run.deadlineAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            })}
          </span>
          <Button type="button" variant="destructive-ghost" size="xs" onClick={() => props.onStop()}>
            {t("conversation.subagents.stop")}
          </Button>
        </footer>
      </Show>
    </article>
  );
}

export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

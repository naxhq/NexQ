import { useCallback, useEffect, useState } from "react";
import { useModelDownload } from "../hooks/useModelDownload";
import { useT } from "../i18n";
import { forgetEveryone, getSpeakerModelStatus, listPeople } from "../lib/ipc";
import { LOCAL_SPEAKERS_AVAILABLE, chooseSpeakerMethod, type SpeakerMethod } from "../lib/speakerMethod";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { skipYouStt } from "../lib/audioMode";
import { Button, ConfirmDialog, Segmented, SettingRow, Switch, Tooltip } from "../ui";
import { showToast } from "../stores/toastStore";
import type { SpeakerModelStatus } from "../lib/types";

/** What the voice model is, said once: its name, terms, training data and cost. */
const MODEL_FACTS = { name: "CAM++", license: "Apache-2.0", data: "VoxCeleb", cpu: "4%" } as const;

function megabytes(bytes: number): string {
  return `${Math.round(bytes / 1_000_000)} MB`;
}

type How = "best" | "local";

/**
 * Speakers & People > Speakers: the one place that decides whether voices on the other side (or in the
 * room) are told apart, and who does it. There is no second switch in the speech settings: this one
 * drives both Deepgram and the voice model on this PC.
 */
export function SpeakersCard() {
  const t = useT("audio");
  const speakers = useConfigStore((s) => s.speakers);
  const setSpeakers = useConfigStore((s) => s.setSpeakers);
  const setModelReady = useConfigStore((s) => s.setSpeakerModelReady);
  const modelReady = useConfigStore((s) => s.speakerModelReady);
  const provider = useConfigStore((s) => s.meetingAudioConfig?.them.stt_provider ?? s.sttProvider);
  const deepgramModel = useConfigStore((s) => s.deepgramConfig.model);
  const inPerson = useMeetingStore((s) => skipYouStt(s.audioMode));
  const { downloads, startDownload, cancelDownload } = useModelDownload();
  const [model, setModel] = useState<SpeakerModelStatus | null>(null);
  // Whether the voice model's status could be read at all: without it there is no size to show.
  const [readFailed, setReadFailed] = useState(false);
  // How many people are remembered when "Recognize people" is switched off: the person decides to keep or forget them.
  const [rememberedOnOff, setRememberedOnOff] = useState<number | null>(null);

  const refresh = useCallback(() => {
    getSpeakerModelStatus()
      .then((status) => {
        setModel(status);
        setReadFailed(false);
        setModelReady(status.downloaded);
      })
      .catch(() => {
        setModel(null);
        setReadFailed(true);
      });
  }, [setModelReady]);
  useEffect(refresh, [refresh]);

  const progress = model ? downloads[`${model.engine}:${model.model_id}`] : undefined;
  const status = progress?.status;
  const busy = status === "downloading" || status === "verifying" || status === "extracting";
  useEffect(() => {
    if (status === "complete") refresh();
  }, [status, refresh]);

  const method: SpeakerMethod = chooseSpeakerMethod({
    enabled: speakers.enabled,
    localOnly: speakers.localOnly,
    provider,
    deepgramModel,
    modelReady,
  });
  const side = inPerson ? t("speakers.sideRoom") : t("speakers.sideThem");
  const how: How = speakers.localOnly ? "local" : "best";
  const size = model ? megabytes(model.size_bytes) : "";

  const start = () => model && void startDownload(model.engine, model.model_id);

  const toggle = (enabled: boolean) => {
    setSpeakers({ enabled });
    // Turning it on for a side this PC has to handle fetches the voice model once, right away.
    if (enabled && model && !model.downloaded && !busy) {
      const next = chooseSpeakerMethod({ enabled, localOnly: speakers.localOnly, provider, deepgramModel, modelReady });
      if (next.kind === "needs_model") start();
    }
  };

  // Remembering voices needs the voice model on this PC (also beside Deepgram, which names the lines itself)
  // and an engine NexQ listens to. Without them the switch cannot be turned on, and says why.
  const engineOutOfReach = method.kind === "unavailable";
  const needsModel = !engineOutOfReach && !modelReady;
  const memoryBlocked = !LOCAL_SPEAKERS_AVAILABLE || engineOutOfReach || needsModel;

  const toggleMemory = (on: boolean) => {
    setSpeakers({ recognizePeople: on });
    if (on) return;
    listPeople()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setRememberedOnOff(list.length);
      })
      .catch(() => {});
  };

  const forgetAll = () => {
    setRememberedOnOff(null);
    forgetEveryone().catch(() => showToast(t("people.failed"), "error"));
  };

  const choose = (next: How) => {
    setSpeakers({ localOnly: next === "local" });
    if (next === "local" && model && !model.downloaded && !busy) start();
  };

  let line: string | null = null;
  switch (method.kind) {
    case "provider":
      line = t("speakers.statusProvider", { side });
      break;
    case "this_pc":
      line = t("speakers.statusThisPc", { side });
      break;
    case "needs_model":
      // No size without a status: say so and offer another try, never "Needs the  voice model".
      if (!model) {
        line = readFailed ? t("speakers.statusReadFailed") : null;
        break;
      }
      line = busy
        ? t("speakers.statusDownloading", { size, percent: progress && progress.percent > 0 ? `, ${Math.round(progress.percent)}%` : "" })
        : status === "error"
          ? t("speakers.statusFailed")
          : t("speakers.statusNeedsModel", { size });
      break;
    case "unavailable":
      line = method.reason === "engine_out_of_reach" ? t("speakers.statusOutOfReach", { side }) : t("speakers.statusLocalOff", { side });
      break;
    case "off":
      break;
  }

  return (
    <section aria-label={t("speakers.title")} className="rounded-xl border border-border/20 bg-card/40 px-4 py-1">
      <SettingRow
        label={t("speakers.switchLabel")}
        description={t("speakers.switchDescription")}
        help={{ term: "tellingSpeakersApart", defaultValue: t("speakers.off") }}
      >
        <Switch checked={speakers.enabled} onChange={toggle} aria-label={t("speakers.switchLabel")} />
      </SettingRow>

      {speakers.enabled && (
        <>
          {LOCAL_SPEAKERS_AVAILABLE && (
            <SettingRow
              label={t("speakers.howLabel")}
              layout="stacked"
              help={{ body: t("speakers.howHelp"), defaultValue: t("speakers.best") }}
            >
              <Segmented<How>
                label={t("speakers.howLabel")}
                value={how}
                onChange={choose}
                options={[
                  { value: "best", label: t("speakers.best") },
                  { value: "local", label: t("speakers.local") },
                ]}
              />
            </SettingRow>
          )}

          <SettingRow
            label={t("people.switchLabel")}
            description={t("people.switchDescription")}
            help={{ body: t("people.switchHelp"), defaultValue: t("speakers.off") }}
            disabled={memoryBlocked && !speakers.recognizePeople}
            disabledReason={
              speakers.recognizePeople || !memoryBlocked
                ? undefined
                : engineOutOfReach
                  ? t("people.reasonEngine")
                  : needsModel && model
                    ? t("people.reasonModel", { size })
                    : undefined
            }
          >
            <div className="flex items-center gap-2">
              {needsModel && method.kind !== "needs_model" && model && !busy && !speakers.recognizePeople && (
                <Tooltip content={t("speakers.downloadHelp", { size })}>
                  <Button size="sm" variant="quiet" onClick={start}>
                    {status === "error" ? t("speakers.tryAgain") : t("speakers.download")}
                  </Button>
                </Tooltip>
              )}
              <Switch
                checked={speakers.recognizePeople}
                onChange={toggleMemory}
                disabled={memoryBlocked && !speakers.recognizePeople}
                aria-label={t("people.switchLabel")}
              />
            </div>
          </SettingRow>

          {line && (
            <div className="flex flex-wrap items-center gap-2 pb-2">
              <p role="status" data-testid="speakers-status" className="ui-meta text-muted-foreground">
                {line}
              </p>
              {method.kind === "needs_model" && model && !busy && (
                <Tooltip content={t("speakers.downloadHelp", { size })}>
                  <Button size="sm" variant="quiet" onClick={start}>
                    {status === "error" ? t("speakers.tryAgain") : t("speakers.download")}
                  </Button>
                </Tooltip>
              )}
              {method.kind === "needs_model" && !model && readFailed && (
                <Tooltip content={t("speakers.retryHelp")}>
                  <Button size="sm" variant="quiet" onClick={refresh}>
                    {t("speakers.tryAgain")}
                  </Button>
                </Tooltip>
              )}
              {method.kind === "needs_model" && model && busy && (
                <Tooltip content={t("speakers.cancelHelp")}>
                  <Button size="sm" variant="ghost" onClick={() => void cancelDownload(model.engine, model.model_id)}>
                    {t("speakers.cancel")}
                  </Button>
                </Tooltip>
              )}
            </div>
          )}

          {LOCAL_SPEAKERS_AVAILABLE && (
            <p className="ui-meta pb-2 text-muted-foreground" data-testid="speakers-model">
              {t("speakers.modelLine", MODEL_FACTS)}
            </p>
          )}
        </>
      )}

      <ConfirmDialog
        open={rememberedOnOff !== null}
        title={t("people.offTitle")}
        body={t("people.offBody", { count: rememberedOnOff ?? 0 })}
        confirmLabel={t("people.offForget")}
        cancelLabel={t("people.offKeep")}
        tone="danger"
        onConfirm={forgetAll}
        onCancel={() => setRememberedOnOff(null)}
      />
    </section>
  );
}

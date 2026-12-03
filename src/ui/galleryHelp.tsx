// Review samples for help: HelpTip, Term and SettingRow. Dev only (shown by gallery.tsx).

import { useState } from "react";
import { Segmented, SettingRow, Switch, Term, HelpTip, Tooltip, Button } from "./index";

export function HelpBlock() {
  const [echo, setEcho] = useState(true);
  const [mode, setMode] = useState("best");
  return (
    <div className="space-y-6">
      <p className="ui-body ui-measure">
        Models are scored by <Term id="wer">WER</Term> on public test sets, and run at a given <Term id="speed">speed</Term>. Hover the
        "i" for a moment, Tab to it, or press it to keep it open (Esc closes).
      </p>

      <div className="max-w-xl divide-y divide-border rounded-lg border border-border px-4">
        <SettingRow
          label="Echo cancellation"
          description="Keeps the other side out of your microphone."
          help={{ term: "echoCancellation", defaultValue: "On" }}
        >
          <Switch checked={echo} onChange={setEcho} aria-label="Echo cancellation" />
        </SettingRow>
        <SettingRow
          label="How to tell speakers apart"
          description="Best available uses the speech engine when it can."
          help={{ title: "How", body: "Best available lets the engine do it where it can. Only on this PC never sends audio online for this.", defaultValue: "Best available" }}
          layout="stacked"
        >
          <Segmented
            label="How to tell speakers apart"
            value={mode}
            onChange={setMode}
            options={[
              { value: "best", label: "Best available" },
              { value: "local", label: "Only on this PC" },
            ]}
          />
        </SettingRow>
        <SettingRow
          label="Hide from screen share"
          help={{ term: "hideFromScreenShare" }}
          disabled
          disabledReason="Needs Windows 10 version 2004 or newer."
        >
          <Switch checked={false} onChange={() => {}} disabled aria-label="Hide from screen share" />
        </SettingRow>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <span className="ui-body inline-flex items-center">
          Retention <HelpTip label="retention" term="retention" />
        </span>
        <span className="ui-body inline-flex items-center">
          A long custom tip
          <HelpTip label="a long custom tip" title="Long text" defaultValue="Off">
            A bubble is at most 18rem wide, so long help wraps. It names what the setting does, the trade-off, and stays readable.
          </HelpTip>
        </span>
        <Tooltip content="Start the meeting (Ctrl+M)">
          <Button>Start meeting</Button>
        </Tooltip>
      </div>
    </div>
  );
}

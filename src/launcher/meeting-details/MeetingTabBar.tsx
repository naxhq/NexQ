import { useEffect, useRef } from "react";
import type { Meeting } from "../../lib/types";
import { FileText, NotebookText, Sparkles, MessageSquare, MessageCircleQuestion, Users, ListTodo, Bookmark } from "lucide-react";
import { useT } from "../../i18n";

export type MeetingTab = "transcript" | "summary" | "notes" | "ask" | "ai" | "speakers" | "actions" | "bookmarks";

interface MeetingTabBarProps {
  activeTab: MeetingTab;
  setActiveTab: (tab: MeetingTab) => void;
  meeting: Meeting;
  /** Show the "Ask" tab (finished meetings only). */
  showAsk?: boolean;
  /** AI Log entries: AI interactions plus answered Ask questions. */
  aiLogCount?: number;
}

export function MeetingTabBar({ activeTab, setActiveTab, meeting, showAsk, aiLogCount }: MeetingTabBarProps) {
  const t = useT("meeting");
  const actionCount = meeting.action_items?.length ?? 0;
  const bookmarkCount = meeting.bookmarks?.length ?? 0;
  // Named remote speaker tags are labels for "Them" lines, not tab entries.
  const speakerCount = meeting.speakers?.filter((s) => s.source !== "remote_tag").length ?? 0;

  const strip = useRef<HTMLDivElement | null>(null);
  // The chosen tab is always in view, however narrow the window.
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [activeTab]);

  return (
    <div className="relative flex items-center border-b border-border/20 px-3 py-1.5" role="tablist" aria-label={t("tabs.sections")}>
      <div ref={strip} className="flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <TabButton
          active={activeTab === "transcript"}
          onClick={() => setActiveTab("transcript")}
          icon={<FileText className="h-3.5 w-3.5" />}
          label={t("tabs.transcript")}
          count={meeting.transcript.length}
        />
        <TabButton
          active={activeTab === "summary"}
          onClick={() => setActiveTab("summary")}
          icon={<Sparkles className="h-3.5 w-3.5" />}
          label={t("tabs.summary")}
          indicator={!!meeting.summary}
        />
        <TabButton
          active={activeTab === "notes"}
          onClick={() => setActiveTab("notes")}
          icon={<NotebookText className="h-3.5 w-3.5" />}
          label={t("tabs.notes")}
        />
        {showAsk && (
          <TabButton
            active={activeTab === "ask"}
            onClick={() => setActiveTab("ask")}
            icon={<MessageCircleQuestion className="h-3.5 w-3.5" />}
            label={t("tabs.ask")}
          />
        )}
        <TabButton
          active={activeTab === "ai"}
          onClick={() => setActiveTab("ai")}
          icon={<MessageSquare className="h-3.5 w-3.5" />}
          label={t("tabs.aiLog")}
          count={aiLogCount ?? meeting.ai_interactions.length}
        />
        <TabButton
          active={activeTab === "speakers"}
          onClick={() => setActiveTab("speakers")}
          icon={<Users className="h-3.5 w-3.5" />}
          label={t("tabs.speakers")}
          count={speakerCount > 0 ? speakerCount : undefined}
        />
        <TabButton
          active={activeTab === "actions"}
          onClick={() => setActiveTab("actions")}
          icon={<ListTodo className="h-3.5 w-3.5" />}
          label={t("tabs.actions")}
          count={actionCount > 0 ? actionCount : undefined}
        />
        <TabButton
          active={activeTab === "bookmarks"}
          onClick={() => setActiveTab("bookmarks")}
          icon={<Bookmark className="h-3.5 w-3.5" />}
          label={t("tabs.bookmarks")}
          count={bookmarkCount > 0 ? bookmarkCount : undefined}
        />
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  count,
  indicator,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count?: number;
  indicator?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      role="tab"
      aria-selected={active}
      className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-200 cursor-pointer ${
        active
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-secondary/40 hover:text-foreground"
      }`}
    >
      {/* Active indicator bar */}
      <span className={`absolute bottom-0 left-2 right-2 h-0.5 rounded-full transition-all duration-200 ${
        active ? "bg-primary scale-x-100" : "bg-transparent scale-x-0"
      }`} />
      {icon}
      {label}
      {count !== undefined && count > 0 && (
        <span className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums font-semibold ${
          active ? "bg-primary/10 text-primary/80" : "bg-primary/5 text-muted-foreground/50"
        }`}>
          {count}
        </span>
      )}
      {indicator && (
        <span className="h-2 w-2 rounded-full bg-success" />
      )}
    </button>
  );
}

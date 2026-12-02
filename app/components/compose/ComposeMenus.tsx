import { Button } from "@cloudflare/kumo";
import {
  ArrowsOutSimpleIcon,
  CalendarPlusIcon,
  CheckIcon,
  ClockIcon,
  LockKeyIcon,
  PrinterIcon,
  TagIcon,
  TextTIcon,
} from "@phosphor-icons/react";
import { useState } from "react";

const QUICK_EMOJIS = [
  "👍", "🙏", "✅", "🚀", "🔥", "🎉",
  "😊", "❤️", "👀", "⚡", "📅", "📌",
  "💡", "🔒", "📎", "✉️", "⏰", "✨",
  "🤝", "💯", "👋", "😎", "🛠️", "💬",
];

const QUICK_LABELS = ["Important", "Work", "Follow Up", "Receipts", "Urgent"];

function getPresetScheduleTimes() {
  const now = new Date();
  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(now.getDate() + 1);
  tomorrowMorning.setHours(8, 0, 0, 0);

  const tomorrowAfternoon = new Date(now);
  tomorrowAfternoon.setDate(now.getDate() + 1);
  tomorrowAfternoon.setHours(13, 0, 0, 0);

  const mondayMorning = new Date(now);
  const daysToMonday = ((8 - now.getDay()) % 7) || 7;
  mondayMorning.setDate(now.getDate() + daysToMonday);
  mondayMorning.setHours(8, 0, 0, 0);

  return [
    { label: "Tomorrow morning", sub: tomorrowMorning.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), iso: tomorrowMorning.toISOString() },
    { label: "Tomorrow afternoon", sub: tomorrowAfternoon.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), iso: tomorrowAfternoon.toISOString() },
    { label: "Monday morning", sub: mondayMorning.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), iso: mondayMorning.toISOString() },
  ];
}

export function ScheduleMenu({
  onSelect,
  onClear,
  currentScheduledAt,
  onClose,
}: {
  onSelect: (iso: string) => void;
  onClear: () => void;
  currentScheduledAt: string | null;
  onClose: () => void;
}) {
  const [customDt, setCustomDt] = useState("");
  const presets = getPresetScheduleTimes();

  return (
    <div className="absolute bottom-full left-0 mb-2 w-72 rounded-xl border border-white/20 bg-zinc-950/95 p-3 shadow-2xl backdrop-blur-xl z-50 text-xs">
      <div className="flex items-center justify-between mb-2">
        <span className="font-semibold text-white flex items-center gap-1.5">
          <ClockIcon size={14} className="text-violet-300" /> Schedule send
        </span>
        {currentScheduledAt && (
          <button
            type="button"
            onClick={() => {
              onClear();
              onClose();
            }}
            className="text-red-300 hover:text-red-200 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>
      <div className="space-y-1">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              onSelect(p.iso);
              onClose();
            }}
            className="w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-white/10 text-zinc-100 cursor-pointer"
          >
            <span className="font-medium">{p.label}</span>
            <span className="text-[11px] text-zinc-400">{p.sub}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 pt-2 border-t border-white/15 space-y-2">
        <label className="block text-[11px] text-zinc-300">Pick custom date &amp; time</label>
        <input
          type="datetime-local"
          value={customDt}
          onChange={(e) => setCustomDt(e.target.value)}
          className="w-full rounded-lg border border-white/20 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
        />
        <Button
          type="button"
          size="sm"
          variant="primary"
          className="w-full"
          disabled={!customDt}
          onClick={() => {
            const parsed = new Date(customDt);
            if (Number.isFinite(parsed.getTime()) && parsed.getTime() > Date.now() + 30_000) {
              onSelect(parsed.toISOString());
              onClose();
            }
          }}
        >
          Schedule Time
        </Button>
      </div>
    </div>
  );
}

export function LinkPopover({
  onInsert,
  onClose,
}: {
  onInsert: (url: string, label: string) => void;
  onClose: () => void;
}) {
  const [url, setUrl] = useState("https://");
  const [label, setLabel] = useState("");
  return (
    <div className="absolute bottom-full left-0 mb-2 w-68 rounded-xl border border-white/20 bg-zinc-950/95 p-3 shadow-2xl backdrop-blur-xl z-50 text-xs space-y-2.5">
      <div className="font-semibold text-white">Insert link</div>
      <input
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://example.com"
        className="w-full rounded-lg border border-white/20 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
      />
      <input
        type="text"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Display text (optional)"
        className="w-full rounded-lg border border-white/20 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
      />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="text-zinc-300 hover:text-white cursor-pointer px-2">
          Cancel
        </button>
        <Button
          type="button"
          size="sm"
          variant="primary"
          onClick={() => {
            if (url.trim()) {
              onInsert(url.trim(), label.trim());
              onClose();
            }
          }}
        >
          Apply
        </Button>
      </div>
    </div>
  );
}

export function EmojiPopover({
  onPick,
  onClose,
}: {
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute bottom-full left-0 mb-2 w-56 rounded-xl border border-white/20 bg-zinc-950/95 p-2.5 shadow-2xl backdrop-blur-xl z-50">
      <div className="grid grid-cols-6 gap-1">
        {QUICK_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => {
              onPick(emoji);
              onClose();
            }}
            className="h-8 w-8 rounded-lg hover:bg-white/15 flex items-center justify-center text-base cursor-pointer"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ConfidentialPopover({
  value,
  onSave,
  onClose,
}: {
  value: { expiresInHours: number; passcode?: string } | null;
  onSave: (next: { expiresInHours: number; passcode?: string } | null) => void;
  onClose: () => void;
}) {
  const [hours, setHours] = useState(value?.expiresInHours ?? 168);
  const [passcode, setPasscode] = useState(value?.passcode ?? "");

  return (
    <div className="absolute bottom-full right-0 sm:left-0 mb-2 w-72 rounded-xl border border-white/20 bg-zinc-950/95 p-3.5 shadow-2xl backdrop-blur-xl z-50 text-xs space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-white flex items-center gap-1.5">
          <LockKeyIcon size={14} className="text-violet-300" /> Confidential mode
        </span>
        {value && (
          <button
            type="button"
            onClick={() => {
              onSave(null);
              onClose();
            }}
            className="text-red-300 hover:text-red-200 cursor-pointer"
          >
            Turn off
          </button>
        )}
      </div>
      <p className="text-[11px] text-zinc-300 leading-relaxed">
        Recipients cannot permanently download and message self-destructs after expiration.
      </p>
      <div>
        <label className="block text-[11px] text-zinc-300 mb-1">Set expiration</label>
        <select
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
          className="w-full rounded-lg border border-white/20 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
        >
          <option value={24}>Expires in 1 day</option>
          <option value={168}>Expires in 1 week</option>
          <option value={720}>Expires in 1 month</option>
        </select>
      </div>
      <div>
        <label className="block text-[11px] text-zinc-300 mb-1">Optional Passcode</label>
        <input
          type="text"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder="Leave blank for notice only"
          className="w-full rounded-lg border border-white/20 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
        />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="text-zinc-300 hover:text-white cursor-pointer px-2">
          Cancel
        </button>
        <Button
          type="button"
          size="sm"
          variant="primary"
          onClick={() => {
            onSave({ expiresInHours: hours, passcode: passcode.trim() || undefined });
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

export function MoreComposeMenu({
  defaultFullscreen,
  plainTextMode,
  spellCheck,
  selectedLabel,
  onToggleDefaultFullscreen,
  onTogglePlainText,
  onPrint,
  onToggleSpellCheck,
  onSelectLabel,
  onHelpSchedule,
  onClose,
}: {
  defaultFullscreen: boolean;
  plainTextMode: boolean;
  spellCheck: boolean;
  selectedLabel: string | null;
  onToggleDefaultFullscreen: () => void;
  onTogglePlainText: () => void;
  onPrint: () => void;
  onToggleSpellCheck: () => void;
  onSelectLabel: (label: string | null) => void;
  onHelpSchedule: () => void;
  onClose: () => void;
}) {
  const [showLabels, setShowLabels] = useState(false);
  return (
    <div className="absolute bottom-full right-0 mb-2 w-60 rounded-xl border border-white/20 bg-zinc-950/95 py-1.5 shadow-2xl backdrop-blur-xl z-50 text-xs text-zinc-100">
      <button
        type="button"
        onClick={() => {
          onToggleDefaultFullscreen();
          onClose();
        }}
        className="w-full flex items-center justify-between px-3 py-2 hover:bg-white/10 cursor-pointer"
      >
        <span className="flex items-center gap-2.5">
          <ArrowsOutSimpleIcon size={15} /> Default to full screen
        </span>
        {defaultFullscreen && <CheckIcon size={14} className="text-violet-300" />}
      </button>

      <button
        type="button"
        onClick={() => {
          onTogglePlainText();
          onClose();
        }}
        className="w-full flex items-center justify-between px-3 py-2 hover:bg-white/10 cursor-pointer"
      >
        <span className="flex items-center gap-2.5">
          <TextTIcon size={15} /> Plain text mode
        </span>
        {plainTextMode && <CheckIcon size={14} className="text-violet-300" />}
      </button>

      <div className="my-1 border-t border-white/10" />

      <button
        type="button"
        onClick={() => {
          onPrint();
          onClose();
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-white/10 cursor-pointer"
      >
        <PrinterIcon size={15} /> Print
      </button>

      <button
        type="button"
        onClick={() => {
          onToggleSpellCheck();
          onClose();
        }}
        className="w-full flex items-center justify-between px-3 py-2 hover:bg-white/10 cursor-pointer"
      >
        <span className="flex items-center gap-2.5">
          <CheckIcon size={15} /> Spell check
        </span>
        {spellCheck && <CheckIcon size={14} className="text-violet-300" />}
      </button>

      <div className="my-1 border-t border-white/10" />

      <div className="relative">
        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          className="w-full flex items-center justify-between px-3 py-2 hover:bg-white/10 cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <TagIcon size={15} /> Label {selectedLabel ? `(${selectedLabel})` : ""}
          </span>
          <span className="text-zinc-400">▸</span>
        </button>
        {showLabels && (
          <div className="mx-2 mb-1 rounded-lg border border-white/15 bg-black/50 p-1 space-y-0.5">
            {QUICK_LABELS.map((lbl) => (
              <button
                key={lbl}
                type="button"
                onClick={() => {
                  onSelectLabel(selectedLabel === lbl ? null : lbl);
                  onClose();
                }}
                className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-white/10 text-left cursor-pointer"
              >
                <span>{lbl}</span>
                {selectedLabel === lbl && <CheckIcon size={13} className="text-violet-300" />}
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          onHelpSchedule();
          onClose();
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-white/10 cursor-pointer"
      >
        <CalendarPlusIcon size={15} className="text-violet-300" /> Help me schedule
      </button>
    </div>
  );
}

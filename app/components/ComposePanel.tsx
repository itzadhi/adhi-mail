import { Banner, Button, Input, Tooltip, useKumoToastManager } from "@cloudflare/kumo";
import {
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
  CaretDownIcon,
  ClockIcon,
  DotsThreeVerticalIcon,
  FloppyDiskIcon,
  ImageIcon,
  LinkSimpleIcon,
  LockKeyIcon,
  MinusIcon,
  PaperclipIcon,
  PaperPlaneTiltIcon,
  PenNibIcon,
  SmileyIcon,
  SparkleIcon,
  TagIcon,
  TextAaIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react";
import type { Editor } from "@tiptap/core";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import {
  ConfidentialPopover,
  EmojiPopover,
  LinkPopover,
  MoreComposeMenu,
  ScheduleMenu,
} from "~/components/compose/ComposeMenus";
import { useComposeForm } from "~/hooks/useComposeForm";
import { escapeHtml, formatBytes, htmlToPlainText } from "~/lib/utils";
import { useMailbox } from "~/queries/mailboxes";
import api from "~/services/api";
import RichTextEditor from "./RichTextEditor";

type OpenMenu = null | "schedule" | "link" | "emoji" | "confidential" | "more" | "signature";

const FULLSCREEN_PREF_KEY = "adhi_compose_default_fullscreen";

export default function ComposePanel() {
  const { mailboxId, folder } = useParams<{ mailboxId: string; folder: string }>();
  const toast = useKumoToastManager();
  const { data: currentMailbox } = useMailbox(mailboxId);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inlineImageRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);

  const [aiPrompt, setAiPrompt] = useState("");
  const [showAiBar, setShowAiBar] = useState(false);
  const [showFormatting, setShowFormatting] = useState(true);
  const [minimized, setMinimized] = useState(false);
  const [defaultFullscreen, setDefaultFullscreen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [plainTextMode, setPlainTextMode] = useState(false);
  const [plainTextValue, setPlainTextValue] = useState("");
  const [spellCheck, setSpellCheck] = useState(true);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const [confidential, setConfidential] = useState<{ expiresInHours: number; passcode?: string } | null>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [sigDraft, setSigDraft] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(FULLSCREEN_PREF_KEY) === "1";
      setDefaultFullscreen(saved);
      if (saved) setFullscreen(true);
    } catch {}
  }, []);

  useEffect(() => {
    const sig = currentMailbox?.settings?.signature;
    setSigDraft(typeof sig === "string" ? sig : sig?.text || "");
  }, [currentMailbox?.settings?.signature]);

  const {
    to, setTo,
    cc, setCc,
    bcc, setBcc,
    fromEmail, setFromEmail,
    aliases,
    showCcBcc, setShowCcBcc,
    subject, setSubject,
    body, setBody,
    attachments, addFiles, removeAttachment,
    error,
    isSavingDraft,
    isSending,
    isAiBusy, handleAiAssist,
    formTitle,
    handleSaveDraft,
    handleSend,
    closeCompose,
    closePanel,
  } = useComposeForm(mailboxId, folder);

  const toggleDefaultFullscreen = () => {
    const next = !defaultFullscreen;
    setDefaultFullscreen(next);
    setFullscreen(next);
    try {
      localStorage.setItem(FULLSCREEN_PREF_KEY, next ? "1" : "0");
    } catch {}
  };

  const togglePlainTextMode = () => {
    if (!plainTextMode) {
      setPlainTextValue(htmlToPlainText(body));
      setPlainTextMode(true);
    } else {
      const html = plainTextValue
        .split(/\n{2,}/)
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
        .join("");
      setBody(html || "<p></p>");
      setPlainTextMode(false);
    }
  };

  const insertTextOrHtml = (htmlSnippet: string, textSnippet: string) => {
    if (plainTextMode) {
      const next = `${plainTextValue}${plainTextValue ? "\n" : ""}${textSnippet}`;
      setPlainTextValue(next);
      setBody(`<p>${escapeHtml(next).replace(/\n/g, "<br>")}</p>`);
      return;
    }
    if (editorRef.current && !editorRef.current.isDestroyed) {
      editorRef.current.chain().focus().insertContent(htmlSnippet).run();
    } else {
      setBody(`${body}${htmlSnippet}`);
    }
  };

  const handleInlineImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.add({ title: "Inline images must be under 2 MB (use Paperclip for up to 5 MB)", variant: "error" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        if (editorRef.current && !editorRef.current.isDestroyed && !plainTextMode) {
          editorRef.current.chain().focus().setImage({ src: reader.result, alt: file.name }).run();
        } else {
          setBody(`${body}<p><img src="${reader.result}" alt="${escapeHtml(file.name)}" /></p>`);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePrint = () => {
    const win = window.open("", "_blank", "width=760,height=640");
    if (!win) return;
    const printableBody = plainTextMode
      ? `<pre style="font-family:sans-serif;white-space:pre-wrap">${escapeHtml(plainTextValue)}</pre>`
      : body;
    win.document.write(
      `<!doctype html><html><head><title>${escapeHtml(subject || "Draft")}</title><style>body{font-family:system-ui,sans-serif;padding:32px;color:#111}h2{margin:0 0 8px}p.meta{color:#555;font-size:13px;margin:0 0 18px;border-bottom:1px solid #ddd;padding-bottom:12px}</style></head><body><h2>${escapeHtml(subject || "(no subject)")}</h2><p class="meta">To: ${escapeHtml(to || "(none)")}</p>${printableBody}</body></html>`,
    );
    win.document.close();
    win.focus();
    win.print();
  };

  const handleHelpSchedule = async () => {
    if (showAiBar) {
      void handleAiAssist(
        "new",
        "Suggest 3 clear 30-minute meeting time slots over the next two business days in a polite bulleted format.",
      );
      return;
    }
    const tomorrow = new Date(Date.now() + 86400_000).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    const dayAfter = new Date(Date.now() + 2 * 86400_000).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    insertTextOrHtml(
      `<p>Here are a few times that work for me:</p><ul><li>${tomorrow}, 10:00 AM – 10:30 AM</li><li>${tomorrow}, 2:30 PM – 3:00 PM</li><li>${dayAfter}, 11:00 AM – 11:30 AM</li></ul>`,
      `Here are a few times that work for me:\n- ${tomorrow}, 10:00 AM - 10:30 AM\n- ${tomorrow}, 2:30 PM - 3:00 PM\n- ${dayAfter}, 11:00 AM - 11:30 AM`,
    );
  };

  if (minimized) {
    return (
      <div className="fixed bottom-3 right-3 sm:right-6 z-40 w-[calc(100vw-1.5rem)] max-w-xs rounded-xl border border-white/25 bg-zinc-950/95 px-4 py-2.5 shadow-2xl backdrop-blur-xl flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="text-xs font-semibold text-white truncate flex-1 text-left cursor-pointer"
        >
          {subject || formTitle}
        </button>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(false)}
            aria-label="Restore compose"
            className="p-1 text-zinc-300 hover:text-white cursor-pointer"
          >
            <ArrowsOutSimpleIcon size={15} />
          </button>
          <button
            type="button"
            onClick={closeCompose}
            aria-label="Close compose"
            className="p-1 text-zinc-300 hover:text-white cursor-pointer"
          >
            <XIcon size={15} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        fullscreen
          ? "fixed inset-0 sm:inset-6 md:inset-10 z-50 flex flex-col sm:rounded-2xl border border-white/20 bg-zinc-950/95 shadow-2xl backdrop-blur-2xl overflow-hidden"
          : "flex flex-col h-full bg-zinc-950/70 backdrop-blur-xl"
      }
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
      }}
    >
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={inlineImageRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="hidden"
        onChange={handleInlineImageUpload}
      />

      {/* Top Window Header (New Message + Minimize / Expand / Close) */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/15 bg-black/30 shrink-0 md:px-5">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm sm:text-base font-semibold text-white truncate">{formTitle}</h2>
          {scheduledAt && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200">
              <ClockIcon size={11} /> {new Date(scheduledAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
            </span>
          )}
          {confidential && (
            <span className="inline-flex items-center gap-1 rounded-md border border-violet-400/40 bg-violet-500/20 px-2 py-0.5 text-[10px] text-violet-200">
              <LockKeyIcon size={11} /> Confidential
            </span>
          )}
          {selectedLabel && (
            <span className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] text-zinc-200">
              <TagIcon size={11} /> {selectedLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label="Minimize"
            className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <MinusIcon size={15} />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            aria-label={fullscreen ? "Exit full screen" : "Full screen"}
            className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            {fullscreen ? <ArrowsInSimpleIcon size={15} /> : <ArrowsOutSimpleIcon size={15} />}
          </button>
          <button
            type="button"
            onClick={closeCompose}
            disabled={isSending}
            aria-label="Close compose"
            className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-md text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <XIcon size={16} />
          </button>
        </div>
      </div>

      {/* Form Body */}
      <form
        onSubmit={(e) =>
          handleSend(e, closePanel, {
            scheduledAt: scheduledAt || undefined,
            label: selectedLabel || undefined,
            confidential,
            plainTextMode,
          })
        }
        className="flex flex-col flex-1 min-h-0"
      >
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 md:px-5 space-y-2.5">
          {error && <Banner variant="error" text={error} />}

          {aliases.length > 0 && (
            <div className="flex items-center gap-2 border-b border-white/10 pb-2">
              <label className="text-xs font-medium text-zinc-300 w-12 shrink-0">From</label>
              <select
                value={fromEmail || currentMailbox?.email || ""}
                onChange={(e) => setFromEmail(e.target.value)}
                className="flex-1 rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1 text-sm text-white"
              >
                {currentMailbox?.email && (
                  <option value={currentMailbox.email}>{currentMailbox.email}</option>
                )}
                {aliases.map((a) => (
                  <option key={a.aliasEmail} value={a.aliasEmail}>
                    {a.aliasEmail} ({a.name})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-2 border-b border-white/10 pb-2">
            <label className="text-xs font-medium text-zinc-300 w-12 shrink-0">To</label>
            <input
              type="text"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="recipient@example.com"
              required
              className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-white placeholder:text-zinc-400 focus:outline-none"
            />
            {!showCcBcc && (
              <button
                type="button"
                onClick={() => setShowCcBcc(true)}
                className="shrink-0 text-xs text-zinc-300 hover:text-white px-1.5 cursor-pointer"
              >
                Cc Bcc
              </button>
            )}
          </div>

          {showCcBcc && (
            <>
              <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                <label className="text-xs font-medium text-zinc-300 w-12 shrink-0">Cc</label>
                <input
                  type="text"
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  placeholder="Separate addresses with commas"
                  className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-white placeholder:text-zinc-400 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                <label className="text-xs font-medium text-zinc-300 w-12 shrink-0">Bcc</label>
                <input
                  type="text"
                  value={bcc}
                  onChange={(e) => setBcc(e.target.value)}
                  placeholder="Separate addresses with commas"
                  className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-white placeholder:text-zinc-400 focus:outline-none"
                />
              </div>
            </>
          )}

          <div className="flex items-center gap-2 border-b border-white/10 pb-2">
            <label className="text-xs font-medium text-zinc-300 w-12 shrink-0">Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              spellCheck={spellCheck}
              placeholder="Subject"
              required
              className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-white placeholder:text-zinc-400 focus:outline-none"
            />
          </div>

          {/* Inline AI Write Assistant Bar */}
          {showAiBar && (
            <div className="rounded-xl border border-violet-400/35 bg-violet-950/40 p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleAiAssist(formTitle.includes("Reply") ? "reply" : "new", aiPrompt);
                    }
                  }}
                  placeholder="Help me write (e.g. Confirm receipt and ask for timeline)..."
                  className="flex-1 min-w-0 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={isAiBusy}
                  icon={<SparkleIcon size={13} />}
                  onClick={() => void handleAiAssist(formTitle.includes("Reply") ? "reply" : "new", aiPrompt)}
                >
                  Generate
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["reply", "Smart Reply"],
                    ["polish", "Polish"],
                    ["shorter", "Make Shorter"],
                    ["formal", "Formal Tone"],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={isAiBusy}
                    onClick={() => void handleAiAssist(mode)}
                    className="rounded-md border border-white/15 bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[11px] text-white cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Editor Area (Rich HTML or Plain Text Mode) */}
          {plainTextMode ? (
            <textarea
              value={plainTextValue}
              onChange={(e) => {
                setPlainTextValue(e.target.value);
                setBody(`<p>${escapeHtml(e.target.value).replace(/\n/g, "<br>")}</p>`);
              }}
              spellCheck={spellCheck}
              placeholder="Write plain text message..."
              className="w-full min-h-[220px] flex-1 rounded-lg border border-white/15 bg-zinc-950/60 p-3 text-base sm:text-sm font-mono text-white focus:outline-none resize-y"
            />
          ) : (
            <div className="rounded-lg overflow-hidden">
              <RichTextEditor
                value={body}
                onChange={setBody}
                showToolbar={showFormatting}
                spellCheck={spellCheck}
                onEditorReady={(ed) => {
                  editorRef.current = ed;
                }}
              />
            </div>
          )}

          {/* Attachments List */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs text-white"
                >
                  <PaperclipIcon size={13} className="text-violet-300" />
                  <span className="truncate max-w-[160px] font-medium">{att.filename}</span>
                  <span className="text-zinc-300 font-mono text-[10px]">{formatBytes(att.size)}</span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(att.id)}
                    className="text-zinc-300 hover:text-white cursor-pointer"
                    aria-label={`Remove ${att.filename}`}
                  >
                    <XIcon size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Gmail-Style Bottom Action Dock */}
        <div className="relative flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-t border-white/15 bg-zinc-950/90 shrink-0 md:px-4">
          <div className="flex flex-wrap items-center gap-1">
            {/* Split Send + Schedule Send Button */}
            <div className="relative inline-flex items-center mr-1.5">
              <button
                type="submit"
                disabled={isSending}
                className="inline-flex items-center gap-1.5 rounded-l-full bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-4 py-1.5 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                <PaperPlaneTiltIcon size={15} />
                <span>{isSending ? "Sending..." : scheduledAt ? "Schedule" : "Send"}</span>
              </button>
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === "schedule" ? null : "schedule")}
                aria-label="Schedule send options"
                className="inline-flex items-center justify-center rounded-r-full border-l border-white/20 bg-violet-600 hover:bg-violet-500 px-2 py-1.5 text-white transition-colors cursor-pointer"
              >
                <CaretDownIcon size={14} />
              </button>
              {openMenu === "schedule" && (
                <ScheduleMenu
                  currentScheduledAt={scheduledAt}
                  onSelect={(iso) => setScheduledAt(iso)}
                  onClear={() => setScheduledAt(null)}
                  onClose={() => setOpenMenu(null)}
                />
              )}
            </div>

            {!plainTextMode && (
              <Tooltip content="Formatting options" side="top" asChild>
                <button
                  type="button"
                  onClick={() => setShowFormatting((v) => !v)}
                  aria-label="Formatting options"
                  className={`p-2 rounded-lg transition-colors cursor-pointer ${
                    showFormatting ? "bg-white/15 text-white" : "text-zinc-300 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <TextAaIcon size={16} />
                </button>
              </Tooltip>
            )}

            <Tooltip content="Help me write (AI)" side="top" asChild>
              <button
                type="button"
                onClick={() => setShowAiBar((v) => !v)}
                aria-label="Help me write"
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  showAiBar ? "bg-violet-600/35 text-violet-200" : "text-zinc-300 hover:text-white hover:bg-white/10"
                }`}
              >
                <SparkleIcon size={16} />
              </button>
            </Tooltip>

            <Tooltip content="Attach files" side="top" asChild>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach files"
                className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <PaperclipIcon size={16} />
              </button>
            </Tooltip>

            <div className="relative">
              <Tooltip content="Insert link" side="top" asChild>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === "link" ? null : "link")}
                  aria-label="Insert link"
                  className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <LinkSimpleIcon size={16} />
                </button>
              </Tooltip>
              {openMenu === "link" && (
                <LinkPopover
                  onInsert={(url, lbl) => {
                    const safeHref = escapeHtml(url);
                    const safeLabel = escapeHtml(lbl || url);
                    insertTextOrHtml(`<a href="${safeHref}">${safeLabel}</a> `, `${lbl ? `${lbl} (${url})` : url} `);
                  }}
                  onClose={() => setOpenMenu(null)}
                />
              )}
            </div>

            <div className="relative">
              <Tooltip content="Insert emoji" side="top" asChild>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === "emoji" ? null : "emoji")}
                  aria-label="Insert emoji"
                  className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <SmileyIcon size={16} />
                </button>
              </Tooltip>
              {openMenu === "emoji" && (
                <EmojiPopover
                  onPick={(emoji) => insertTextOrHtml(emoji, emoji)}
                  onClose={() => setOpenMenu(null)}
                />
              )}
            </div>

            <Tooltip content="Insert photo" side="top" asChild>
              <button
                type="button"
                onClick={() => inlineImageRef.current?.click()}
                aria-label="Insert photo"
                className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ImageIcon size={16} />
              </button>
            </Tooltip>

            <div className="relative">
              <Tooltip content="Toggle confidential mode" side="top" asChild>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === "confidential" ? null : "confidential")}
                  aria-label="Confidential mode"
                  className={`p-2 rounded-lg transition-colors cursor-pointer ${
                    confidential ? "bg-violet-600/35 text-violet-200" : "text-zinc-300 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <LockKeyIcon size={16} />
                </button>
              </Tooltip>
              {openMenu === "confidential" && (
                <ConfidentialPopover
                  value={confidential}
                  onSave={setConfidential}
                  onClose={() => setOpenMenu(null)}
                />
              )}
            </div>

            <div className="relative">
              <Tooltip content="Insert signature" side="top" asChild>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === "signature" ? null : "signature")}
                  aria-label="Insert signature"
                  className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <PenNibIcon size={16} />
                </button>
              </Tooltip>
              {openMenu === "signature" && (
                <div className="absolute bottom-full right-0 sm:left-0 mb-2 w-64 rounded-xl border border-white/20 bg-zinc-950/95 p-3 shadow-2xl backdrop-blur-xl z-50 text-xs space-y-2">
                  <div className="font-semibold text-white">Signature</div>
                  <textarea
                    rows={2}
                    value={sigDraft}
                    onChange={(e) => setSigDraft(e.target.value)}
                    placeholder="Best regards,\nAdhi"
                    className="w-full rounded-lg border border-white/20 bg-zinc-900 p-2 text-xs text-white"
                  />
                  <div className="flex justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (sigDraft.trim()) {
                          insertTextOrHtml(
                            `<p><br>--<br>${escapeHtml(sigDraft).replace(/\n/g, "<br>")}</p>`,
                            `\n--\n${sigDraft}`,
                          );
                        }
                        setOpenMenu(null);
                      }}
                      className="text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      Insert now
                    </button>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        if (!mailboxId) return;
                        try {
                          await api.updateMailbox(mailboxId, {
                            ...(currentMailbox?.settings || {}),
                            signature: {
                              enabled: Boolean(sigDraft.trim()),
                              text: sigDraft,
                            },
                          });
                          toast.add({ title: "Default signature saved" });
                        } catch {
                          toast.add({ title: "Could not save signature", variant: "error" });
                        }
                        setOpenMenu(null);
                      }}
                    >
                      Save default
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <Tooltip content="More options" side="top" asChild>
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === "more" ? null : "more")}
                  aria-label="More options"
                  className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <DotsThreeVerticalIcon size={16} />
                </button>
              </Tooltip>
              {openMenu === "more" && (
                <MoreComposeMenu
                  defaultFullscreen={defaultFullscreen}
                  plainTextMode={plainTextMode}
                  spellCheck={spellCheck}
                  selectedLabel={selectedLabel}
                  onToggleDefaultFullscreen={toggleDefaultFullscreen}
                  onTogglePlainText={togglePlainTextMode}
                  onPrint={handlePrint}
                  onToggleSpellCheck={() => setSpellCheck((v) => !v)}
                  onSelectLabel={setSelectedLabel}
                  onHelpSchedule={() => void handleHelpSchedule()}
                  onClose={() => setOpenMenu(null)}
                />
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 ml-auto">
            <Tooltip content="Save draft" side="top" asChild>
              <button
                type="button"
                disabled={isSavingDraft}
                onClick={handleSaveDraft}
                aria-label="Save draft"
                className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <FloppyDiskIcon size={16} />
              </button>
            </Tooltip>
            <Tooltip content="Discard draft" side="top" asChild>
              <button
                type="button"
                disabled={isSending}
                onClick={closeCompose}
                aria-label="Discard draft"
                className="p-2 rounded-lg text-zinc-300 hover:text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
              >
                <TrashIcon size={16} />
              </button>
            </Tooltip>
          </div>
        </div>
      </form>
    </div>
  );
}

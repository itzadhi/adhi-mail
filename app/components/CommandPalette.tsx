// Command Palette Component (Cmd+K / Ctrl+K) and Global Keyboard Navigation
import { useEffect, useState, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import {
  MagnifyingGlassIcon,
  PaperPlaneTiltIcon,
  TrayIcon,
  ArchiveIcon,
  TrashIcon,
  KeyIcon,
  BookOpenIcon,
  SignOutIcon,
  XIcon,
  AtIcon,
  LightningIcon,
  WebhooksLogoIcon,
  UsersIcon,
  ShieldCheckIcon,
  HouseIcon,
} from "@phosphor-icons/react";

interface CommandItem {
  id: string;
  title: string;
  subtitle?: string;
  category: "Navigation" | "Workspace" | "Actions" | "Developer";
  icon: React.ReactNode;
  shortcut?: string;
  action: () => void;
}

interface CommandPaletteProps {
  onCompose?: () => void;
  onNavigate?: (path: string) => void;
}

export function CommandPalette({ onCompose, onNavigate }: CommandPaletteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { mailboxId } = useParams<{ mailboxId: string }>();

  const go = (path: string) => {
    setIsOpen(false);
    if (onNavigate) {
      onNavigate(path);
    } else {
      navigate(path);
    }
  };

  const mailboxPrefix = mailboxId ? `/mailbox/${encodeURIComponent(mailboxId)}` : null;

  const commands: CommandItem[] = [
    ...(onCompose
      ? [
          {
            id: "compose",
            title: "Compose new email",
            subtitle: "Open email composer in current mailbox",
            category: "Actions" as const,
            icon: <PaperPlaneTiltIcon size={16} />,
            shortcut: "C",
            action: () => {
              setIsOpen(false);
              onCompose();
            },
          },
        ]
      : []),
    ...(mailboxPrefix
      ? [
          {
            id: "inbox",
            title: "Go to Inbox",
            category: "Navigation" as const,
            icon: <TrayIcon size={16} />,
            shortcut: "G I",
            action: () => go(`${mailboxPrefix}/emails/inbox`),
          },
          {
            id: "sent",
            title: "Go to Sent",
            category: "Navigation" as const,
            icon: <PaperPlaneTiltIcon size={16} />,
            shortcut: "G S",
            action: () => go(`${mailboxPrefix}/emails/sent`),
          },
          {
            id: "archive",
            title: "Go to Archive",
            category: "Navigation" as const,
            icon: <ArchiveIcon size={16} />,
            shortcut: "G A",
            action: () => go(`${mailboxPrefix}/emails/archive`),
          },
          {
            id: "trash",
            title: "Go to Trash",
            category: "Navigation" as const,
            icon: <TrashIcon size={16} />,
            action: () => go(`${mailboxPrefix}/emails/trash`),
          },
        ]
      : []),
    {
      id: "home",
      title: "Workspace Console",
      subtitle: "View all mailboxes and workspace health",
      category: "Workspace",
      icon: <HouseIcon size={16} />,
      shortcut: "G H",
      action: () => go("/"),
    },
    {
      id: "aliases",
      title: "Manage Project Aliases",
      subtitle: "Create expiring project-x@itzadhi.in aliases",
      category: "Workspace",
      icon: <AtIcon size={16} />,
      action: () => go("/?tab=aliases"),
    },
    {
      id: "rules",
      title: "Manage Automation Rules",
      subtitle: "Configure inbound triggers, labels, and forwards",
      category: "Workspace",
      icon: <LightningIcon size={16} />,
      action: () => go("/?tab=rules"),
    },
    {
      id: "webhooks",
      title: "Webhooks & Delivery Logs",
      subtitle: "Manage HMAC-signed webhook endpoints",
      category: "Developer",
      icon: <WebhooksLogoIcon size={16} />,
      action: () => go("/?tab=webhooks"),
    },
    {
      id: "api-keys",
      title: "API Keys & Scopes",
      subtitle: "Create and revoke scoped API tokens",
      category: "Developer",
      icon: <KeyIcon size={16} />,
      action: () => go("/?tab=keys"),
    },
    {
      id: "team",
      title: "Team & Access Control",
      subtitle: "Manage invites, roles, and permissions",
      category: "Workspace",
      icon: <UsersIcon size={16} />,
      action: () => go("/?tab=team"),
    },
    {
      id: "audit",
      title: "Security Audit Log",
      subtitle: "Inspect privileged actions and IP trail",
      category: "Developer",
      icon: <ShieldCheckIcon size={16} />,
      action: () => go("/?tab=audit"),
    },
    {
      id: "api-docs",
      title: "OpenAPI 3.1 Reference",
      subtitle: "Interactive REST API docs at /api/docs",
      category: "Developer",
      icon: <BookOpenIcon size={16} />,
      action: () => {
        setIsOpen(false);
        window.open("/api/docs", "_blank");
      },
    },
    {
      id: "logout",
      title: "Sign Out",
      category: "Actions",
      icon: <SignOutIcon size={16} />,
      action: () => {
        setIsOpen(false);
        fetch("/api/v1/auth/logout", { method: "POST" }).finally(() => {
          window.location.assign("/login");
        });
      },
    },
  ];

  const filtered = commands.filter(
    (cmd) =>
      cmd.title.toLowerCase().includes(search.toLowerCase()) ||
      (cmd.subtitle || "").toLowerCase().includes(search.toLowerCase()) ||
      cmd.category.toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
    };

    const handleCustomOpen = () => setIsOpen(true);

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("adhi:open-palette", handleCustomOpen);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("adhi:open-palette", handleCustomOpen);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setSearch("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [search]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/70 backdrop-blur-sm"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-zinc-950/95 border border-white/15 rounded-2xl shadow-2xl overflow-hidden backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center px-4 py-3.5 border-b border-white/10 gap-3">
          <MagnifyingGlassIcon size={18} className="text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Jump to workspace view, folder, or developer action..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
              } else if (e.key === "Enter" && filtered[selectedIndex]) {
                e.preventDefault();
                filtered[selectedIndex].action();
              }
            }}
            className="w-full !bg-transparent !border-0 !shadow-none text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none"
          />
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-white/5 border border-white/10 rounded">
            ESC
          </kbd>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="text-zinc-500 hover:text-zinc-200 p-1 rounded-lg"
            aria-label="Close command palette"
          >
            <XIcon size={16} />
          </button>
        </div>

        {/* Command List */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-zinc-500">
              No matching commands found.
            </div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                onClick={() => cmd.action()}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-colors text-left ${
                  idx === selectedIndex
                    ? "bg-violet-500/15 text-white border border-violet-500/30"
                    : "text-zinc-300 border border-transparent hover:bg-white/[0.04]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className={idx === selectedIndex ? "text-violet-400 shrink-0" : "text-zinc-400 shrink-0"}>
                    {cmd.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium truncate">{cmd.title}</div>
                    {cmd.subtitle && (
                      <div className="text-xs text-zinc-500 truncate">{cmd.subtitle}</div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-3">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                    {cmd.category}
                  </span>
                  {cmd.shortcut && (
                    <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-white/5 border border-white/10 rounded text-zinc-300">
                      {cmd.shortcut}
                    </kbd>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2.5 bg-white/[0.02] border-t border-white/10 flex items-center justify-between text-[11px] text-zinc-500">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Execute</span>
          </div>
          <span className="font-mono">Adhi Mail · Cmd+K</span>
        </div>
      </div>
    </div>
  );
}

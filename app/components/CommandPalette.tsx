// Command Palette Component (Cmd+K / Ctrl+K) and Keyboard Navigation
import { useEffect, useState, useRef } from "react";
import {
  MagnifyingGlassIcon,
  PaperPlaneTiltIcon,
  TrayIcon,
  ArchiveIcon,
  GearIcon,
  KeyIcon,
  BookOpenIcon,
  SignOutIcon,
  XIcon,
} from "@phosphor-icons/react";

interface CommandItem {
  id: string;
  title: string;
  category: "Navigation" | "Actions" | "Developer";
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

  const commands: CommandItem[] = [
    {
      id: "compose",
      title: "Compose new email",
      category: "Actions",
      icon: <PaperPlaneTiltIcon size={18} />,
      shortcut: "C",
      action: () => {
        setIsOpen(false);
        onCompose?.();
      },
    },
    {
      id: "inbox",
      title: "Go to Inbox",
      category: "Navigation",
      icon: <TrayIcon size={18} />,
      shortcut: "G I",
      action: () => {
        setIsOpen(false);
        onNavigate?.("/mailbox/inbox");
      },
    },
    {
      id: "sent",
      title: "Go to Sent",
      category: "Navigation",
      icon: <PaperPlaneTiltIcon size={18} />,
      shortcut: "G S",
      action: () => {
        setIsOpen(false);
        onNavigate?.("/mailbox/sent");
      },
    },
    {
      id: "archive",
      title: "Go to Archive",
      category: "Navigation",
      icon: <ArchiveIcon size={18} />,
      shortcut: "G A",
      action: () => {
        setIsOpen(false);
        onNavigate?.("/mailbox/archive");
      },
    },
    {
      id: "api-keys",
      title: "Manage API Keys",
      category: "Developer",
      icon: <KeyIcon size={18} />,
      action: () => {
        setIsOpen(false);
        window.location.href = "/api/v1/api-keys";
      },
    },
    {
      id: "api-docs",
      title: "View API Docs & OpenAPI Reference",
      category: "Developer",
      icon: <BookOpenIcon size={18} />,
      action: () => {
        setIsOpen(false);
        window.open("/api/docs", "_blank");
      },
    },
    {
      id: "logout",
      title: "Sign Out",
      category: "Actions",
      icon: <SignOutIcon size={18} />,
      action: () => {
        setIsOpen(false);
        fetch("/api/v1/auth/logout", { method: "POST" }).then(() => {
          window.location.href = "/login";
        });
      },
    },
  ];

  const filtered = commands.filter((cmd) =>
    cmd.title.toLowerCase().includes(search.toLowerCase()) ||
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

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setSelectedIndex(0);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/60 backdrop-blur-sm"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center px-4 py-3 border-b border-zinc-800 gap-3">
          <MagnifyingGlassIcon size={20} className="text-zinc-400" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Type a command or search..."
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
            className="w-full bg-transparent text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none"
          />
          <button
            onClick={() => setIsOpen(false)}
            className="text-zinc-500 hover:text-zinc-300 p-1 rounded"
          >
            <XIcon size={16} />
          </button>
        </div>

        {/* Command List */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-zinc-500">
              No matching commands found.
            </div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                onClick={() => cmd.action()}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-colors text-left ${
                  idx === selectedIndex
                    ? "bg-purple-600/20 text-purple-200 border border-purple-500/30"
                    : "text-zinc-300 hover:bg-zinc-800/60"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className={idx === selectedIndex ? "text-purple-400" : "text-zinc-400"}>
                    {cmd.icon}
                  </span>
                  <span>{cmd.title}</span>
                </div>
                {cmd.shortcut && (
                  <kbd className="px-2 py-0.5 text-xs bg-zinc-800 text-zinc-400 rounded border border-zinc-700 font-mono">
                    {cmd.shortcut}
                  </kbd>
                )}
              </button>
            ))
          )}
        </div>

        {/* Footer shortcuts hint */}
        <div className="px-4 py-2 bg-zinc-950/50 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-500">
          <span>
            Navigate <kbd className="font-mono text-zinc-400">↑</kbd> <kbd className="font-mono text-zinc-400">↓</kbd>
          </span>
          <span>
            Select <kbd className="font-mono text-zinc-400">Enter</kbd>
          </span>
          <span>
            Close <kbd className="font-mono text-zinc-400">Esc</kbd>
          </span>
        </div>
      </div>
    </div>
  );
}

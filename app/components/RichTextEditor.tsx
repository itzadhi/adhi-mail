// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Button, Tooltip } from "@cloudflare/kumo";
import {
	ArrowClockwiseIcon,
	ArrowCounterClockwiseIcon,
	CodeIcon,
	HighlighterIcon,
	ImageIcon,
	LinkBreakIcon,
	LinkSimpleIcon,
	ListBulletsIcon,
	ListNumbersIcon,
	MinusIcon,
	QuotesIcon,
	TextAlignCenterIcon,
	TextAlignLeftIcon,
	TextAlignRightIcon,
	TextBIcon,
	TextHTwoIcon,
	TextItalicIcon,
	TextStrikethroughIcon,
	TextUnderlineIcon,
} from "@phosphor-icons/react";
import { Color } from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import TiptapImage from "@tiptap/extension-image";
import LinkExtension from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { type ChangeEvent, useCallback, useEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";

interface RichTextEditorProps {
	value: string;
	onChange: (value: string) => void;
	showToolbar?: boolean;
	spellCheck?: boolean;
	onEditorReady?: (editor: Editor | null) => void;
}

export default function RichTextEditor({
	value,
	onChange,
	showToolbar = true,
	spellCheck = true,
	onEditorReady,
}: RichTextEditorProps) {
	const imageInputRef = useRef<HTMLInputElement>(null);

	const editor = useEditor({
		extensions: [
			StarterKit,
			Underline,
			TextAlign.configure({ types: ["heading", "paragraph"] }),
			LinkExtension.configure({ openOnClick: false }),
			TiptapImage.configure({ allowBase64: true }),
			TextStyle,
			Color,
			Highlight.configure({ multicolor: true }),
		],
		content: value,
		editorProps: {
			attributes: {
				spellcheck: spellCheck ? "true" : "false",
				class:
					"prose prose-sm prose-invert max-w-none focus:outline-none min-h-[200px] p-3.5 text-sm text-white [&_blockquote]:border-l-2 [&_blockquote]:border-violet-400 [&_blockquote]:pl-3 [&_blockquote]:text-zinc-300 [&_blockquote]:bg-white/5 [&_blockquote]:py-1 [&_blockquote]:my-2 [&_blockquote]:text-xs [&_blockquote]:rounded-r-sm [&_img]:max-w-full [&_img]:rounded-lg [&_pre]:bg-black/50 [&_pre]:p-3 [&_pre]:rounded-lg [&_pre]:font-mono [&_pre]:text-xs",
			},
		},
		onUpdate: ({ editor }) => {
			onChange(editor.getHTML());
		},
	});

	useEffect(() => {
		onEditorReady?.(editor);
		return () => onEditorReady?.(null);
	}, [editor, onEditorReady]);

	useEffect(() => {
		if (editor && !editor.isDestroyed && editor.view?.dom) {
			editor.view.dom.setAttribute("spellcheck", spellCheck ? "true" : "false");
		}
	}, [editor, spellCheck]);

	useEffect(() => {
		if (editor && !editor.isDestroyed && value !== editor.getHTML()) {
			editor.commands.setContent(value);
			const rafId = requestAnimationFrame(() => {
				if (!editor.isDestroyed) {
					editor.commands.focus("start");
				}
			});
			return () => cancelAnimationFrame(rafId);
		}
	}, [value, editor]);

	const setLink = useCallback(() => {
		if (!editor) return;
		const previousUrl = editor.getAttributes("link").href;
		const url = window.prompt("Link URL", previousUrl);
		if (url === null) return;
		if (url === "") {
			editor.chain().focus().extendMarkRange("link").unsetLink().run();
			return;
		}
		editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
	}, [editor]);

	const handleInlineImageFile = (e: ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file || !editor) return;
		if (file.size > 2 * 1024 * 1024) {
			window.alert("Inline images must be under 2 MB. For larger files, use the paperclip attachment button.");
			return;
		}
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === "string") {
				editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run();
			}
		};
		reader.readAsDataURL(file);
	};

	if (!editor) return null;

	return (
		<div className="rounded-lg border border-white/15 overflow-hidden flex flex-col h-full bg-zinc-950/50">
			<input
				ref={imageInputRef}
				type="file"
				accept="image/png,image/jpeg,image/gif,image/webp"
				className="hidden"
				onChange={handleInlineImageFile}
			/>

			{/* Full Rich Text Toolbar (toggled by Aa button) */}
			{showToolbar && (
			<div className="flex flex-wrap items-center gap-0.5 bg-zinc-900/80 px-2 py-1.5 border-b border-white/15 shrink-0">
				<Tooltip content="Bold" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("bold") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<TextBIcon size={15} />}
						onClick={() => editor.chain().focus().toggleBold().run()}
						aria-label="Bold"
					/>
				</Tooltip>
				<Tooltip content="Italic" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("italic") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<TextItalicIcon size={15} />}
						onClick={() => editor.chain().focus().toggleItalic().run()}
						aria-label="Italic"
					/>
				</Tooltip>
				<Tooltip content="Underline" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("underline") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<TextUnderlineIcon size={15} />}
						onClick={() => editor.chain().focus().toggleUnderline().run()}
						aria-label="Underline"
					/>
				</Tooltip>
				<Tooltip content="Strikethrough" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("strike") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<TextStrikethroughIcon size={15} />}
						onClick={() => editor.chain().focus().toggleStrike().run()}
						aria-label="Strikethrough"
					/>
				</Tooltip>
				<Tooltip content="Heading" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("heading", { level: 2 }) ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<TextHTwoIcon size={15} />}
						onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
						aria-label="Heading"
					/>
				</Tooltip>
				<Tooltip content="Highlight" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("highlight") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<HighlighterIcon size={15} />}
						onClick={() => editor.chain().focus().toggleHighlight({ color: "#5b21b6" }).run()}
						aria-label="Highlight"
					/>
				</Tooltip>

				<div className="mx-1 h-4 w-px bg-white/15" />

				<Tooltip content="Align Left" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive({ textAlign: "left" }) ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<TextAlignLeftIcon size={15} />}
						onClick={() => editor.chain().focus().setTextAlign("left").run()}
						aria-label="Align Left"
					/>
				</Tooltip>
				<Tooltip content="Align Center" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive({ textAlign: "center" }) ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<TextAlignCenterIcon size={15} />}
						onClick={() => editor.chain().focus().setTextAlign("center").run()}
						aria-label="Align Center"
					/>
				</Tooltip>
				<Tooltip content="Align Right" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive({ textAlign: "right" }) ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<TextAlignRightIcon size={15} />}
						onClick={() => editor.chain().focus().setTextAlign("right").run()}
						aria-label="Align Right"
					/>
				</Tooltip>

				<div className="mx-1 h-4 w-px bg-white/15" />

				<Tooltip content="Bullet list" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("bulletList") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<ListBulletsIcon size={15} />}
						onClick={() => editor.chain().focus().toggleBulletList().run()}
						aria-label="Bullet list"
					/>
				</Tooltip>
				<Tooltip content="Numbered list" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("orderedList") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<ListNumbersIcon size={15} />}
						onClick={() => editor.chain().focus().toggleOrderedList().run()}
						aria-label="Numbered list"
					/>
				</Tooltip>
				<Tooltip content="Blockquote" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("blockquote") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<QuotesIcon size={15} />}
						onClick={() => editor.chain().focus().toggleBlockquote().run()}
						aria-label="Blockquote"
					/>
				</Tooltip>
				<Tooltip content="Code block" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("codeBlock") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<CodeIcon size={15} />}
						onClick={() => editor.chain().focus().toggleCodeBlock().run()}
						aria-label="Code block"
					/>
				</Tooltip>

				<div className="mx-1 h-4 w-px bg-white/15" />

				<Tooltip content="Insert inline image" side="bottom" asChild>
					<Button
						type="button"
						variant="ghost"
						shape="square"
						size="sm"
						icon={<ImageIcon size={15} />}
						onClick={() => imageInputRef.current?.click()}
						aria-label="Insert inline image"
					/>
				</Tooltip>
				<Tooltip content="Link" side="bottom" asChild>
					<Button
						type="button"
						variant={editor.isActive("link") ? "secondary" : "ghost"}
						shape="square"
						size="sm"
						icon={<LinkSimpleIcon size={15} />}
						onClick={setLink}
						aria-label="Link"
					/>
				</Tooltip>
				{editor.isActive("link") && (
					<Tooltip content="Remove link" side="bottom" asChild>
						<Button
							type="button"
							variant="ghost"
							shape="square"
							size="sm"
							icon={<LinkBreakIcon size={15} />}
							onClick={() => editor.chain().focus().unsetLink().run()}
							aria-label="Remove link"
						/>
					</Tooltip>
				)}
				<Tooltip content="Horizontal rule" side="bottom" asChild>
					<Button
						type="button"
						variant="ghost"
						shape="square"
						size="sm"
						icon={<MinusIcon size={15} />}
						onClick={() => editor.chain().focus().setHorizontalRule().run()}
						aria-label="Horizontal rule"
					/>
				</Tooltip>

				<div className="mx-1 h-4 w-px bg-white/15" />

				<Tooltip content="Undo" side="bottom" asChild>
					<Button
						type="button"
						variant="ghost"
						shape="square"
						size="sm"
						icon={<ArrowCounterClockwiseIcon size={15} />}
						onClick={() => editor.chain().focus().undo().run()}
						disabled={!editor.can().undo()}
						aria-label="Undo"
					/>
				</Tooltip>
				<Tooltip content="Redo" side="bottom" asChild>
					<Button
						type="button"
						variant="ghost"
						shape="square"
						size="sm"
						icon={<ArrowClockwiseIcon size={15} />}
						onClick={() => editor.chain().focus().redo().run()}
						disabled={!editor.can().redo()}
						aria-label="Redo"
					/>
				</Tooltip>
			</div>
			)}

			<div className="flex-1 overflow-y-auto">
				<EditorContent editor={editor} />
			</div>
		</div>
	);
}

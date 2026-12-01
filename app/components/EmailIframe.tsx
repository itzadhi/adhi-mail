// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { MoonIcon, SunIcon } from "@phosphor-icons/react";
import DOMPurify from "dompurify";
import { useCallback, useEffect, useRef, useState } from "react";

interface EmailIframeProps {
	body: string;
	/** When true, iframe auto-sizes to content height instead of filling parent */
	autoSize?: boolean;
}

/**
 * Hydrate same-origin attachment image URLs (/api/v1/...) into data: URIs
 * so sandboxed srcdoc iframes (which lack same-origin cookies) render inline images cleanly.
 */
async function hydrateInlineAttachmentImages(html: string): Promise<string> {
	const matches = Array.from(
		html.matchAll(/(\/api\/v1\/mailboxes\/[^"'\s)>]+\/attachments\/[^"'\s)>]+)/g),
	);
	if (matches.length === 0) return html;

	const uniqueUrls = Array.from(new Set(matches.map((m) => m[1])));
	const urlMap = new Map<string, string>();

	await Promise.all(
		uniqueUrls.map(async (url) => {
			try {
				const res = await fetch(url, { credentials: "include" });
				if (!res.ok) return;
				const blob = await res.blob();
				const dataUrl = await new Promise<string>((resolve) => {
					const reader = new FileReader();
					reader.onloadend = () =>
						resolve(typeof reader.result === "string" ? reader.result : "");
					reader.onerror = () => resolve("");
					reader.readAsDataURL(blob);
				});
				if (dataUrl) urlMap.set(url, dataUrl);
			} catch {
				// Leave original URL if fetch fails
			}
		}),
	);

	let result = html;
	for (const [url, dataUrl] of urlMap.entries()) {
		result = result.split(url).join(dataUrl);
	}
	return result;
}

export default function EmailIframe({ body, autoSize }: EmailIframeProps) {
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const [height, setHeight] = useState(autoSize ? 120 : 0);
	const [paperMode, setPaperMode] = useState<"dark" | "light">("dark");

	const handleMessage = useCallback(
		(event: MessageEvent) => {
			if (!autoSize) return;
			if (event.source !== iframeRef.current?.contentWindow) return;
			if (
				event.data &&
				typeof event.data === "object" &&
				event.data.__emailIframeHeight &&
				typeof event.data.height === "number" &&
				event.data.height > 0
			) {
				setHeight(event.data.height);
			}
		},
		[autoSize],
	);

	useEffect(() => {
		window.addEventListener("message", handleMessage);
		return () => window.removeEventListener("message", handleMessage);
	}, [handleMessage]);

	useEffect(() => {
		const iframe = iframeRef.current;
		if (!iframe || !body) return;

		let cancelled = false;

		const renderIframe = async () => {
			const cleanBody = DOMPurify.sanitize(body, {
				USE_PROFILES: { html: true },
				FORBID_TAGS: ["style"],
				ADD_ATTR: ["target"],
				FORCE_BODY: true,
			});

			const hydratedBody = await hydrateInlineAttachmentImages(cleanBody);
			if (cancelled || !iframeRef.current) return;

			const padding = autoSize ? "8px" : "24px";
			const isLight = paperMode === "light";

			const heightScript = autoSize
				? `<script>
					function reportHeight() {
						var h = document.body.scrollHeight;
						if (h > 0) parent.postMessage({ __emailIframeHeight: true, height: h }, "*");
					}
					reportHeight();
					window.addEventListener("load", reportHeight);
					setTimeout(reportHeight, 60);
					setTimeout(reportHeight, 250);
					setTimeout(reportHeight, 700);
				<\/script>`
				: "";

			const darkStyles = `
				html { background: #12121a !important; color-scheme: dark; }
				body {
					color: #f4f4f5 !important;
					background: #12121a !important;
				}
				body * {
					color: #f4f4f5;
					border-color: rgba(255,255,255,.16);
				}
				a { color: #c4b5fd !important; text-decoration: underline; }
				blockquote {
					border-left: 3px solid #a78bfa !important;
					padding-left: 1em;
					margin-left: 0;
					color: #d4d4d8 !important;
				}
				pre, code {
					background: rgba(255,255,255,.08) !important;
					color: #f4f4f5 !important;
				}
				img {
					background: rgba(255,255,255,.06);
					border-radius: 6px;
				}
			`;

			const lightStyles = `
				html { background: #ffffff !important; color-scheme: light; }
				body {
					color: #18181b !important;
					background: #ffffff !important;
				}
				a { color: #5b21b6 !important; text-decoration: underline; }
				blockquote {
					border-left: 3px solid #7c3aed !important;
					padding-left: 1em;
					margin-left: 0;
					color: #52525b !important;
				}
				pre, code {
					background: #f4f4f5 !important;
					color: #18181b !important;
				}
			`;

			iframeRef.current.srcdoc = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob: cid: https: http:; script-src 'unsafe-inline';">
<style>
* { box-sizing: border-box; }
body {
	font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
	font-size: 14px;
	line-height: 1.65;
	padding: ${padding};
	margin: 0;
	word-wrap: break-word;
	overflow-wrap: break-word;
	${autoSize ? "overflow: hidden;" : ""}
}
[style*="position: fixed"], [style*="position:fixed"], [style*="position: absolute"], [style*="position:absolute"] {
	position: relative !important;
}
img {
	max-width: 100%;
	height: auto;
	display: inline-block;
	object-fit: contain;
}
pre {
	padding: 12px;
	border-radius: 6px;
	overflow-x: auto;
	font-size: 13px;
}
table { border-collapse: collapse; max-width: 100%; }
td, th { padding: 4px 8px; }
p { margin: 6px 0; }
h1, h2, h3 { margin: 10px 0 6px; }
ul, ol { padding-left: 20px; margin: 6px 0; }
${isLight ? lightStyles : darkStyles}
</style>
</head>
<body>${hydratedBody}${heightScript}</body>
</html>`;
		};

		void renderIframe();
		return () => {
			cancelled = true;
		};
	}, [body, autoSize, paperMode]);

	return (
		<div className={`relative ${autoSize ? "" : "h-full"}`}>
			<button
				type="button"
				onClick={() => setPaperMode((m) => (m === "dark" ? "light" : "dark"))}
				className="absolute top-2 right-3 z-10 inline-flex items-center gap-1 rounded-md border border-white/15 bg-zinc-900/85 hover:bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 shadow-sm backdrop-blur cursor-pointer"
				title={paperMode === "dark" ? "Switch email to light paper view (best for logos/newsletters)" : "Switch email to dark mode"}
			>
				{paperMode === "dark" ? <SunIcon size={12} /> : <MoonIcon size={12} />}
				<span>{paperMode === "dark" ? "Light View" : "Dark View"}</span>
			</button>

			<iframe
				ref={iframeRef}
				className={`block w-full border-0 rounded-md ${paperMode === "light" ? "bg-white" : ""}`}
				style={autoSize ? { height: `${height}px` } : { height: "100%" }}
				sandbox="allow-scripts allow-popups allow-top-navigation-by-user-activation"
				title="Email content"
			/>
		</div>
	);
}

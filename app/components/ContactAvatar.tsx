import { useState } from "react";

interface ContactAvatarProps {
	email?: string;
	isSelf?: boolean;
	className?: string;
}

function avatarData(email: string) {
	const value = email.trim().toLowerCase();
	let hash = 0;
	for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
	const hue = hash % 360;
	const initial = (email.split(/[.@]/)[0] || email || "?").charAt(0).toUpperCase();
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g"><stop stop-color="hsl(${hue} 70% 72%)"/><stop offset="1" stop-color="hsl(${(hue + 55) % 360} 72% 48%)"/></linearGradient></defs><rect width="64" height="64" rx="20" fill="url(#g)"/><circle cx="32" cy="26" r="12" fill="white" fill-opacity=".9"/><path d="M12 60c2-13 10-19 20-19s18 6 20 19" fill="white" fill-opacity=".9"/><text x="32" y="35" text-anchor="middle" font-family="Arial,sans-serif" font-size="16" font-weight="700" fill="hsl(${hue} 35% 24%)">${initial}</text></svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export default function ContactAvatar({ email = "", isSelf = false, className = "" }: ContactAvatarProps) {
	const [failed, setFailed] = useState(false);
	const fallback = avatarData(email);
	const external = `https://unavatar.io/${encodeURIComponent(email.trim().toLowerCase())}`;
	return <img src={failed ? fallback : isSelf ? "/adhi-logo.png" : external} alt={`${email || "Contact"} avatar`} referrerPolicy="no-referrer" onError={() => setFailed(true)} className={`h-9 w-9 shrink-0 rounded-2xl object-cover shadow-sm ring-2 ring-white/70 ${className}`} />;
}

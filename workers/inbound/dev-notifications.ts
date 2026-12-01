// Developer Notification Parser for Adhi Mail
// Extracts structured metadata: build status, PR/issue links, stack traces, OTP codes, magic links

export interface DevNotificationMetadata {
  provider?: "github" | "gitlab" | "sentry" | "vercel" | "cloudflare" | "pagerduty" | "jira" | "ci";
  actionType?: "pr" | "issue" | "build" | "alert" | "review" | "incident";
  status?: "success" | "failed" | "passed" | "pending" | "triggered" | "resolved";
  title?: string;
  repo?: string;
  prNumber?: number;
  issueNumber?: number;
  url?: string;
  links?: { label: string; url: string }[];
  stackTrace?: string;
  otpCode?: string;
  magicLink?: string;
}

function stripTagsForOtp(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractStrictOtp(subject: string, bodyText: string, bodyHtml = ""): string | undefined {
  const cleanBody = bodyText && bodyText.trim().length > 0 ? bodyText : stripTagsForOtp(bodyHtml);
  const text = `${subject}\n${cleanBody}`;

  const strictPatterns = [
    /(?:verification|security|login|sign[- ]?in|one[- ]?time|otp|passcode|2fa|two[- ]?factor|auth|confirmation)\s*(?:code|pin|token|password|number)?\s*(?:is|:|\-)\s*([0-9]{4,8}|[0-9]{3}-[0-9]{3})\b/i,
    /\b(?:use|enter)\s+(?:the\s+)?(?:code|pin|otp)?\s*([0-9]{4,8}|[0-9]{3}-[0-9]{3})\b[^.\n]{0,45}\b(?:verify|verification|confirm|login|sign[- ]?in|authenticate|security)\b/i,
    /\b([0-9]{4,8})\s+is your\s+(?:[a-z]+\s+){0,2}(?:verification|security|confirmation|login|otp|one[- ]?time)\s+(?:code|pin|passcode)\b/i,
    /\b(?:otp|passcode|verification code)\s*[:#]\s*([0-9]{4,8})\b/i,
  ];

  for (const pat of strictPatterns) {
    const match = text.match(pat);
    if (match && match[1]) {
      return match[1].replace("-", "");
    }
  }
  return undefined;
}

export function parseDevNotification(
  subject: string,
  from: string,
  bodyText: string,
  bodyHtml: string,
  headers: Record<string, string> = {}
): { type: string | null; metadata: DevNotificationMetadata } {
  const meta: DevNotificationMetadata = { links: [] };
  const fromLower = from.toLowerCase();
  const subjectLower = subject.toLowerCase();
  const text = `${subject}\n${bodyText}\n${bodyHtml}`;

  // 1. Strict OTP Code Extraction (requires verification/OTP context; ignores CSS/IDs/dates)
  const otp = extractStrictOtp(subject, bodyText, bodyHtml);
  if (otp) {
    meta.otpCode = otp;
  }

  // 2. Magic Link Extraction (explicit verification/magic-link query/token links only)
  const magicLinkPattern = /https?:\/\/[^\s"'>]+(?:magic[-_]?link|verify[-_]?email|[?&](?:token|otp|code)=)[^\s"'>]*/i;
  const magicMatch = (bodyHtml || bodyText).match(magicLinkPattern);
  if (magicMatch) {
    meta.magicLink = magicMatch[0].replace(/&amp;/g, "&");
  }

  // 3. GitHub
  if (fromLower.includes("notifications@github.com") || headers["x-github-reason"] || text.includes("github.com/")) {
    meta.provider = "github";
    const repoSubjectMatch = subject.match(/\[([^\]]+)\]/);
    const linkMatch = text.match(/github\.com\/([^/\s"'>]+)\/([^/\s"'>]+)\/pull\/(\d+)/i);
    const prNumberMatch = subject.match(/(?:PR|Pull Request)\s*#(\d+)/i) || subject.match(/#(\d+)/);

    if (linkMatch) {
      meta.actionType = "pr";
      meta.repo = `${linkMatch[1]}/${linkMatch[2]}`;
      meta.prNumber = parseInt(linkMatch[3], 10);
      meta.url = `https://github.com/${meta.repo}/pull/${meta.prNumber}`;
    } else if (prNumberMatch) {
      meta.actionType = "pr";
      meta.prNumber = parseInt(prNumberMatch[1], 10);
      if (repoSubjectMatch) meta.repo = repoSubjectMatch[1];
      meta.url = `https://github.com/${meta.repo || ""}/pull/${meta.prNumber}`;
    }

    const issueLinkMatch = text.match(/github\.com\/([^/\s"'>]+)\/([^/\s"'>]+)\/issues\/(\d+)/i);
    const issueNumberMatch = subject.match(/(?:Issue)?\s*#(\d+)/i);
    if (!meta.prNumber) {
      if (issueLinkMatch) {
        meta.actionType = "issue";
        meta.repo = `${issueLinkMatch[1]}/${issueLinkMatch[2]}`;
        meta.issueNumber = parseInt(issueLinkMatch[3], 10);
        meta.url = `https://github.com/${meta.repo}/issues/${meta.issueNumber}`;
      } else if (issueNumberMatch) {
        meta.actionType = "issue";
        meta.issueNumber = parseInt(issueNumberMatch[1], 10);
        if (repoSubjectMatch) meta.repo = repoSubjectMatch[1];
        meta.url = `https://github.com/${meta.repo || ""}/issues/${meta.issueNumber}`;
      }
    }
    if (subjectLower.includes("failed") || text.includes("workflow run failed")) meta.status = "failed";
    else if (subjectLower.includes("passed") || subjectLower.includes("success")) meta.status = "success";

    return { type: "github", metadata: meta };
  }

  // 4. GitLab
  if (fromLower.includes("gitlab") || headers["x-gitlab-project"]) {
    meta.provider = "gitlab";
    if (subjectLower.includes("merge request") || subjectLower.includes("!")) meta.actionType = "pr";
    if (subjectLower.includes("pipeline failed")) meta.status = "failed";
    else if (subjectLower.includes("pipeline passed")) meta.status = "success";
    return { type: "gitlab", metadata: meta };
  }

  // 5. Sentry
  if (fromLower.includes("sentry.io") || headers["x-sentry-project"]) {
    meta.provider = "sentry";
    meta.actionType = "alert";
    meta.status = "triggered";

    const stackMatch = bodyText.match(/(?:Error|Exception|Traceback)[\s\S]{10,800}(?:\n\s+at [^\n]+){1,5}/i);
    if (stackMatch) {
      meta.stackTrace = stackMatch[0].slice(0, 1000);
    }
    return { type: "sentry", metadata: meta };
  }

  // 6. Vercel
  if (fromLower.includes("vercel") || fromLower.includes("zeit.co")) {
    meta.provider = "vercel";
    meta.actionType = "build";
    if (subjectLower.includes("failed") || subjectLower.includes("error")) meta.status = "failed";
    else if (subjectLower.includes("deployed") || subjectLower.includes("success")) meta.status = "success";
    return { type: "vercel", metadata: meta };
  }

  // 7. Cloudflare
  if (fromLower.includes("cloudflare.com") || subjectLower.includes("cloudflare")) {
    meta.provider = "cloudflare";
    meta.actionType = "alert";
    return { type: "cloudflare", metadata: meta };
  }

  // 8. PagerDuty
  if (fromLower.includes("pagerduty") || subjectLower.includes("incident #")) {
    meta.provider = "pagerduty";
    meta.actionType = "incident";
    if (subjectLower.includes("resolved")) meta.status = "resolved";
    else if (subjectLower.includes("triggered") || subjectLower.includes("alert")) meta.status = "triggered";
    return { type: "pagerduty", metadata: meta };
  }

  // 9. JIRA
  if (fromLower.includes("atlassian.net") || fromLower.includes("jira")) {
    meta.provider = "jira";
    meta.actionType = "issue";
    const jiraKeyMatch = subject.match(/\b([A-Z][A-Z0-9]+-\d+)\b/);
    if (jiraKeyMatch) {
      meta.title = jiraKeyMatch[1];
    }
    return { type: "jira", metadata: meta };
  }

  // 10. General OTP/Magic Link
  if (meta.otpCode || meta.magicLink) {
    return { type: meta.otpCode ? "otp" : "magic_link", metadata: meta };
  }

  return { type: null, metadata: meta };
}

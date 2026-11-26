// Rules Engine for Adhi Mail
// Matches inbound messages against user-defined rules and executes actions

export interface RuleCondition {
  field: "sender" | "recipient" | "subject" | "body" | "header";
  headerName?: string;
  operator: "contains" | "equals" | "starts_with" | "ends_with" | "regex";
  value: string;
}

export interface RuleAction {
  type: "label" | "archive" | "forward" | "webhook" | "auto_reply" | "mark_read" | "mark_starred";
  target?: string;
  forwardTo?: string;
  webhookUrl?: string;
  replyBody?: string;
  label?: string;
}

export interface RuleDefinition {
  id: string;
  name: string;
  priority: number;
  isActive: boolean;
  conditions: RuleCondition[];
  actions: RuleAction[];
}

export function evaluateCondition(
  cond: RuleCondition,
  msg: {
    sender: string;
    recipient: string;
    subject: string;
    bodyText: string;
    headers: Record<string, string>;
  }
): boolean {
  let source = "";
  switch (cond.field) {
    case "sender":
      source = msg.sender.toLowerCase();
      break;
    case "recipient":
      source = msg.recipient.toLowerCase();
      break;
    case "subject":
      source = msg.subject.toLowerCase();
      break;
    case "body":
      source = msg.bodyText.toLowerCase();
      break;
    case "header":
      if (!cond.headerName) return false;
      source = (msg.headers[cond.headerName.toLowerCase()] || "").toLowerCase();
      break;
  }

  const target = cond.value.toLowerCase();

  switch (cond.operator) {
    case "contains":
      return source.includes(target);
    case "equals":
      return source === target;
    case "starts_with":
      return source.startsWith(target);
    case "ends_with":
      return source.endsWith(target);
    case "regex":
      try {
        const re = new RegExp(cond.value, "i");
        return re.test(source);
      } catch {
        return false;
      }
    default:
      return false;
  }
}

export function matchesRule(
  rule: RuleDefinition,
  msg: {
    sender: string;
    recipient: string;
    subject: string;
    bodyText: string;
    headers: Record<string, string>;
  }
): boolean {
  if (!rule.isActive || rule.conditions.length === 0) return false;
  // All conditions must match (AND)
  return rule.conditions.every((cond) => evaluateCondition(cond, msg));
}

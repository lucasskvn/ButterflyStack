export interface SecretPatternRule {
  id: string;
  label: string;
  regex: RegExp;
}

export const SECRET_RULES: readonly SecretPatternRule[] = [
  {
    id: "AWS_ACCESS_KEY",
    label: "AWS Access Key ID",
    regex: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    id: "GITHUB_TOKEN",
    label: "GitHub Personal Access Token",
    regex: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
  },
  {
    id: "STRIPE_LIVE_KEY",
    label: "Stripe Live Secret Key",
    regex: /\bsk_live_[A-Za-z0-9]{16,}\b/,
  },
  {
    id: "SLACK_TOKEN",
    label: "Slack Token",
    regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  },
  {
    id: "PRIVATE_KEY_HEADER",
    label: "Private Key PEM Header",
    regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  },
];

export function findSecretRuleMatch(text: string): SecretPatternRule | null {
  for (const rule of SECRET_RULES) {
    if (rule.regex.test(text)) {
      return rule;
    }
  }
  return null;
}

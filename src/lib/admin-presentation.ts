const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function adminDate(value: string | null) {
  return value ? dateFormat.format(new Date(value)) + " UTC" : "—";
}

export function adminMoney(cents: number, currency = "usd") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

export function adminUserStatus(account: { suspended: boolean; email_confirmed_at: string | null }) {
  if (account.suspended) return "Suspended";
  return account.email_confirmed_at ? "Verified" : "Unverified";
}

// The owner's notification settings, in tenants.settings.notifications.
// Pure.

export type NotificationSettings = {
  /** One email when a lead first leaves a contact number. Default on. */
  new_lead_email?: boolean;
  /** Where it goes. Absent: the owner's account email. */
  email_to?: string;
};

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/;

export const isEmailAddress = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 254 && EMAIL.test(value.trim());

/** Whatever was stored, as a safe value; undefined when there is nothing to keep. */
export function parseNotificationSettings(value: unknown): NotificationSettings | undefined {
  if (!value || typeof value !== "object") return undefined;
  const root = value as Record<string, unknown>;
  const out: NotificationSettings = {};
  if (root.new_lead_email === true || root.new_lead_email === false) out.new_lead_email = root.new_lead_email;
  if (isEmailAddress(root.email_to)) out.email_to = root.email_to.trim();
  return Object.keys(out).length ? out : undefined;
}

/** On unless the owner turned it off. */
export const newLeadEmailOn = (settings: { notifications?: NotificationSettings } | null | undefined): boolean =>
  settings?.notifications?.new_lead_email !== false;

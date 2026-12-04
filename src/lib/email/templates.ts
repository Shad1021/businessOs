const esc = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export type EmailContent = { subject: string; html: string; text: string };

/** Shared, table-based layout so it renders in Gmail/Outlook. Branding: Business OS. */
function layout(opts: { preheader: string; heading: string; paragraphs: string[]; action?: { label: string; url: string }; footer?: string }): string {
  const body = opts.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#3b4453">${esc(p)}</p>`).join("");
  const button = opts.action
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0"><tr><td style="background:#4568E8;border-radius:6px"><a href="${esc(opts.action.url)}" style="display:inline-block;padding:12px 20px;color:#ffffff;font-weight:600;font-size:14px;text-decoration:none">${esc(opts.action.label)}</a></td></tr></table><p style="margin:0 0 14px;font-size:12px;color:#6b7381">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all">${esc(opts.action.url)}</span></p>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#F7F8FA;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F7F8FA;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e6ec;border-radius:8px">
<tr><td style="padding:22px 28px;border-bottom:1px solid #e3e6ec;font-weight:700;font-size:16px;color:#171F2B">business<span style="color:#4568E8">OS</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#171F2B">${esc(opts.heading)}</h1>${body}${button}
</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #e3e6ec;font-size:12px;color:#8a919d">${esc(opts.footer ?? "Sent by Business OS. If you were not expecting this email, you can ignore it.")}</td></tr>
</table></td></tr></table></body></html>`;
}

function text(heading: string, paragraphs: string[], action?: { label: string; url: string }) {
  return [heading, "", ...paragraphs, ...(action ? ["", `${action.label}: ${action.url}`] : []), "", "— Business OS"].join("\n");
}

function build(subject: string, heading: string, paragraphs: string[], action?: { label: string; url: string }, footer?: string): EmailContent {
  return { subject, html: layout({ preheader: paragraphs[0] ?? heading, heading, paragraphs, action, footer }), text: text(heading, paragraphs, action) };
}

export const templates = {
  verifyEmail: (p: { name: string; url: string }) =>
    build("Verify your email address", `Welcome, ${p.name}`, ["Confirm your email address to secure your Business OS account. This link expires in 24 hours."], { label: "Verify email", url: p.url }),
  passwordReset: (p: { name: string; url: string }) =>
    build("Reset your password", "Reset your password", [`Hi ${p.name}, we received a request to reset your Business OS password. This link expires in 1 hour and can be used once.`, "If you did not request this, you can safely ignore this email — your password will not change."], { label: "Choose a new password", url: p.url }),
  passwordChanged: (p: { name: string }) =>
    build("Your password was changed", "Your password was changed", [`Hi ${p.name}, the password for your Business OS account was just changed and other sessions were signed out.`, "If this wasn't you, reset your password immediately and contact your workspace owner."]),
  invitation: (p: { workspace: string; inviter: string; role: string; url: string }) =>
    build(`You're invited to ${p.workspace} on Business OS`, `Join ${p.workspace}`, [`${p.inviter} invited you to join ${p.workspace} as ${p.role}. The invitation expires in 7 days.`], { label: "Accept invitation", url: p.url }),
  document: (p: { workspace: string; kind: string; number: string; amount: string; url: string; message?: string; dueDate?: string }) =>
    build(`${p.kind} ${p.number} from ${p.workspace}`, `${p.kind} ${p.number}`, [p.message || `${p.workspace} has sent you ${p.kind.toLowerCase()} ${p.number} for ${p.amount}.`, ...(p.dueDate ? [`Due date: ${p.dueDate}.`] : [])], { label: `View ${p.kind.toLowerCase()}`, url: p.url }, `Sent on behalf of ${p.workspace} via Business OS.`),
  invoiceReminder: (p: { workspace: string; number: string; balance: string; dueDate: string; url: string }) =>
    build(`Reminder: invoice ${p.number} from ${p.workspace}`, `Payment reminder for ${p.number}`, [`This is a friendly reminder that invoice ${p.number} has an outstanding balance of ${p.balance}, due ${p.dueDate}.`, "If you have already paid, thank you — please disregard this message."], { label: "View invoice", url: p.url }, `Sent on behalf of ${p.workspace} via Business OS.`),
  paymentReceipt: (p: { workspace: string; receipt: string; amount: string; url: string }) =>
    build(`Receipt ${p.receipt} from ${p.workspace}`, "Thank you for your payment", [`${p.workspace} has recorded your payment of ${p.amount}. Your receipt number is ${p.receipt}.`], { label: "View receipt", url: p.url }, `Sent on behalf of ${p.workspace} via Business OS.`),
  welcomeCustomer: (p: { workspace: string; name: string; message?: string }) =>
    build(`Welcome from ${p.workspace}`, `Welcome, ${p.name}`, [p.message || `Thank you for choosing ${p.workspace}. We look forward to working with you.`], undefined, `Sent on behalf of ${p.workspace} via Business OS.`),
  notification: (p: { title: string; body: string; url?: string }) =>
    build(p.title, p.title, [p.body], p.url ? { label: "Open Business OS", url: p.url } : undefined),
  custom: (p: { workspace: string; subject: string; body: string }) =>
    build(p.subject, p.subject, p.body.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean), undefined, `Sent on behalf of ${p.workspace} via Business OS.`),
};

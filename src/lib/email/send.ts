import { db } from "@/lib/db/prisma";
import { enqueueJob } from "@/lib/jobs/queue";
import type { EmailContent } from "./templates";

export function emailProvider(): "smtp" | "resend" | "postmark" | null {
  const p = process.env.EMAIL_PROVIDER?.toLowerCase();
  if (p === "smtp" && process.env.SMTP_HOST) return "smtp";
  if (p === "resend" && process.env.RESEND_API_KEY) return "resend";
  if (p === "postmark" && process.env.POSTMARK_SERVER_TOKEN) return "postmark";
  return null;
}

/** Stores the email in the outbox and schedules delivery. Returns the outbox id. */
export async function queueEmail(input: { to: string; template: string; content: EmailContent; workspaceId?: string | null }) {
  const message = await db.emailMessage.create({
    data: {
      to: input.to,
      subject: input.content.subject,
      html: input.content.html,
      text: input.content.text,
      template: input.template,
      workspaceId: input.workspaceId ?? null,
    },
  });
  await enqueueJob("email.send", { emailId: message.id }, { workspaceId: input.workspaceId ?? undefined });
  return message.id;
}

const from = () => process.env.EMAIL_FROM || "Business OS <no-reply@localhost>";

/** Delivers one outbox message through the configured provider. Throws on transient failure (job retries). */
export async function deliverEmail(emailId: string) {
  const message = await db.emailMessage.findUnique({ where: { id: emailId } });
  if (!message || message.status === "SENT") return;
  const provider = emailProvider();

  if (!provider) {
    await db.emailMessage.update({
      where: { id: emailId },
      data: { status: "NOT_CONFIGURED", lastError: "No email provider configured (EMAIL_PROVIDER)." },
    });
    if (process.env.NODE_ENV !== "production") {
      console.info(`\n[email:not-sent] No provider configured. To: ${message.to}\nSubject: ${message.subject}\n${message.text}\n`);
    }
    return;
  }

  await db.emailMessage.update({ where: { id: emailId }, data: { attempts: { increment: 1 }, provider } });
  try {
    let providerMessageId: string | undefined;
    if (provider === "smtp") {
      const nodemailer = await import("nodemailer");
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === "true",
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
      });
      const info = await transport.sendMail({ from: from(), to: message.to, subject: message.subject, html: message.html, text: message.text });
      providerMessageId = info.messageId;
    } else if (provider === "resend") {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: from(), to: [message.to], subject: message.subject, html: message.html, text: message.text }),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok) throw new Error(`Resend ${res.status}: ${body.message ?? "request failed"}`);
      providerMessageId = body.id;
    } else {
      const res = await fetch("https://api.postmarkapp.com/email", {
        method: "POST",
        headers: { "X-Postmark-Server-Token": process.env.POSTMARK_SERVER_TOKEN!, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ From: from(), To: message.to, Subject: message.subject, HtmlBody: message.html, TextBody: message.text }),
      });
      const body = (await res.json().catch(() => ({}))) as { MessageID?: string; Message?: string };
      if (!res.ok) throw new Error(`Postmark ${res.status}: ${body.Message ?? "request failed"}`);
      providerMessageId = body.MessageID;
    }
    await db.emailMessage.update({ where: { id: emailId }, data: { status: "SENT", sentAt: new Date(), providerMessageId, lastError: null } });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    await db.emailMessage.update({ where: { id: emailId }, data: { status: "FAILED", lastError: msg.slice(0, 1000) } });
    throw error;
  }
}

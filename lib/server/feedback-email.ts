import "server-only";
import { Resend } from "resend";
import { z } from "zod";
import { feedbackPageUrl, type FeedbackReport } from "../feedback-validation";
import {recordMailAcceptance} from "./mail-diagnostics";

const labels = { incorrect_answer: "Falsche Antwort", technical_problem: "Technisches Problem", outdated_information: "Veraltete Information", other: "Sonstiges" };
export class FeedbackConfigurationError extends Error {}
export class FeedbackDeliveryError extends Error {}
export function feedbackEmailConfig(env = process.env, form: "report" | "project" = "report") {
  const key = env.RESEND_API_KEY?.trim();
  const project = form === "project";
  const from = (project && env.PROJECT_FROM_EMAIL?.trim()) || env.FEEDBACK_FROM_EMAIL?.trim();
  // Never send a report to the project inbox if the report route is missing.
  const to = (project ? env.FEEDBACK_TO_EMAIL : env.REPORT_TO_EMAIL)?.trim();
  const owner = env.RESEND_ACCOUNT_EMAIL?.trim();
  const team = env.FORJU_APPROVED_EMAIL?.trim();
  const sandbox = Boolean(from && /@(?:[^@]+\.)?resend\.dev$/i.test(from));
  const approvedRecipient = to === team || (project && to === owner);
  // Resend's test sender can only reach the registered account address.
  const approved = approvedRecipient && (!sandbox || (from === "onboarding@resend.dev" && to === owner));
  if (!key || !from || !to || !approved || !z.email().safeParse(from).success || !z.email().safeParse(to).success) {
    throw new FeedbackConfigurationError("Configure the mail provider, sender and approved server recipient.");
  }
  return { key, from, to };
}
export function escapeEmailHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}
export function feedbackEmail(report: FeedbackReport) {
  const rows: [string, string][] = [
    ["Art des Problems", labels[report.type]], ["Beschreibung", report.description],
    ["Kontakt-E-Mail", report.email || "Nicht angegeben"],
    ...(report.exchange ? [["Gemeldete Frage", report.exchange.question], ["Gemeldete Antwort", report.exchange.answer]] as [string, string][] : []),
    ["Seite", report.pageUrl ? feedbackPageUrl(report.pageUrl) : "Nicht angegeben"],
    ["Pfad", report.pathname?.split(/[?#]/)[0] || "Nicht angegeben"],
    ["Seitentitel", report.pageTitle || "Nicht angegeben"], ["Zeitpunkt", report.timestamp],
    ["Sprache", report.language?.toUpperCase() || "Nicht angegeben"],
    ["Browser", report.userAgent || "Nicht angegeben"],
    ["Viewport", `${report.viewportWidth ?? "?"} × ${report.viewportHeight ?? "?"}`],
    ...(report.conversationId ? [["Conversation ID", report.conversationId] as [string, string]] : []),
    ...(report.sessionId ? [["Session ID", report.sessionId] as [string, string]] : []),
  ];
  return {
    subject: `[ForJu Compass] ${labels[report.type]}`,
    text: `ForJu Compass\nNeue Rückmeldung\n\n${rows.map(([label, value]) => `${label}:\n${value}`).join("\n\n")}`,
    html: `<!doctype html><html lang="de"><body style="margin:0;background:#fffdfb;font-family:Arial,sans-serif;color:#2d1e1e"><main style="max-width:640px;margin:24px auto;padding:28px;border:1px solid #eadedc;border-radius:20px"><p style="color:#861456;font-weight:bold">ForJu Compass</p><h1 style="font-size:24px">Neue Rückmeldung</h1>${rows.map(([label, value]) => `<h2 style="font-size:14px;margin:24px 0 6px;color:#6b5a5a">${escapeEmailHtml(label)}</h2><p style="margin:0;white-space:pre-wrap;overflow-wrap:anywhere">${escapeEmailHtml(value)}</p>`).join("")}</main></body></html>`,
  };
}
export async function sendFeedbackEmail(report: FeedbackReport, idempotencyKey: string) {
  const config = feedbackEmailConfig();
  const resend = new Resend(config.key);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      resend.emails.send({ from: config.from, to: [config.to], ...(report.email ? { replyTo: report.email } : {}), ...feedbackEmail(report) }, { idempotencyKey }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new FeedbackDeliveryError("provider_timeout")), 15000); }),
    ]);
    if (result.error || !result.data?.id) throw new FeedbackDeliveryError("provider_rejected");
    recordMailAcceptance("feedback",result.data.id);
    return result.data.id;
  } finally { if (timer) clearTimeout(timer); }
}

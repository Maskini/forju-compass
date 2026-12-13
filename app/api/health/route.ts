import {assistantAvailability} from "@/lib/server/assistant";
import {feedbackEmailConfig} from "@/lib/server/feedback-email";
import {projectMailConfig} from "@/lib/server/project-submission";
export const runtime="nodejs";
export const dynamic="force-dynamic";
// No external calls. Liveness stays distinct from provider readiness so an
// exhausted allowance cannot cause the host to restart and reset its ledger.
export function GET(){
  const assistant=assistantAvailability();
  let feedbackDelivery="unavailable";
  try {
    feedbackEmailConfig();
    feedbackDelivery="configured-not-verified";
  } catch {
    // Invalid settings disable reports independently of project submissions.
  }
  return Response.json({status:"alive",assistant,feedbackDelivery,
    projectDelivery:projectMailConfig()?"configured-not-verified":"unavailable"},
    {status:200,headers:{"Cache-Control":"no-store"}});
}

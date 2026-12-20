import { notFound } from "next/navigation";
import { foremanTicket, projectByToken } from "@/lib/http";
import { tgUsername } from "@/lib/telegram";
import Capture from "./capture";

export const dynamic = "force-dynamic";

export default async function CapturePage(props: PageProps<"/c/[token]">) {
  const { token } = await props.params;
  const { t } = await props.searchParams;
  const project = await projectByToken(token);
  if (!project) notFound();
  // ?t=<ticket> comes from the Telegram bot's "Get it signed" button.
  const sign = typeof t === "string" && (await foremanTicket(token, t)) ? t : null;
  return <Capture token={token} project={project.name} gc={project.gc_name} bot={(await tgUsername()) ?? null} signTicket={sign} />;
}

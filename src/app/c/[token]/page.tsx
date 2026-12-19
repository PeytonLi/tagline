import { notFound } from "next/navigation";
import { projectByToken } from "@/lib/http";
import Capture from "./capture";

export default async function CapturePage(props: PageProps<"/c/[token]">) {
  const { token } = await props.params;
  const project = await projectByToken(token);
  if (!project) notFound();
  return <Capture token={token} project={project.name} gc={project.gc_name} />;
}

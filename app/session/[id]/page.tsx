import { RemoteViewer } from "@/components/RemoteViewer";

export default async function SessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RemoteViewer sessionId={id} />;
}

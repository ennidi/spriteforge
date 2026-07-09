import { redirect } from "next/navigation";

export default function ProjectImportPage({ params }: { params: { id: string } }) {
  redirect(`/projects/${params.id}/characters`);
}

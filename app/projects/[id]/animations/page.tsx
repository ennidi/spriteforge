import { redirect } from "next/navigation";

export default function ProjectAnimationsPage({ params }: { params: { id: string } }) {
  redirect(`/projects/${params.id}/characters`);
}

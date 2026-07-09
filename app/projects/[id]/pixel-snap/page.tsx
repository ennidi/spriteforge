import { redirect } from "next/navigation";

export default function PixelSnapPage({ params }: { params: { id: string } }) {
  redirect(`/projects/${params.id}/characters`);
}

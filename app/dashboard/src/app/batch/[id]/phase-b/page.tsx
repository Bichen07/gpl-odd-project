import { notFound, redirect } from "next/navigation";

export default async function PhaseBCase({ params }: { params: Promise<{ id: string }> }) {
  if ((await params).id !== "8") notFound();
  redirect("/batch/8");
}

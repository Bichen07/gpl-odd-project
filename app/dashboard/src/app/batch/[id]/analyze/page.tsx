import { redirect } from "next/navigation";

export default async function Page({
  params,
}: {
  params?: Promise<any>;
}) {
  const { id } = await params;
  redirect(`/batch/${id}`);
}

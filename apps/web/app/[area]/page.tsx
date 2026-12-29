import { notFound } from "next/navigation";
import { Records } from "../records";
export default async function Page({
  params,
}: {
  params: Promise<{ area: string }>;
}) {
  const { area } = await params;
  if (
    !["inbox", "investigations", "releases", "settings", "reviews"].includes(
      area,
    )
  )
    notFound();
  return <Records area={area} />;
}

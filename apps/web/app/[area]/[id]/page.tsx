import { notFound } from "next/navigation";
import { Records } from "../../records";
export default async function Page({
  params,
}: {
  params: Promise<{ area: string; id: string }>;
}) {
  const { area, id } = await params;
  if (
    !["inbox", "investigations", "releases", "reviews"].includes(area) ||
    !/^[a-f0-9]{32}$/.test(id)
  )
    notFound();
  return <Records area={area} id={id} />;
}

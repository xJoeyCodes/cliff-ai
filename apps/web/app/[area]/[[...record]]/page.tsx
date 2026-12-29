import { notFound } from "next/navigation";
import { Records } from "../../records";
export default async function Page({
  params,
}: {
  params: Promise<{ area: string; record?: string[] }>;
}) {
  const { area, record } = await params;
  if (
    !["inbox", "investigations", "releases", "settings", "reviews"].includes(
      area,
    ) ||
    (record?.length &&
      (!/^[a-f0-9]{32}$/.test(record[0]) ||
        record.length !== 1 ||
        area === "settings"))
  )
    notFound();
  return <Records area={area} id={record?.[0]} />;
}

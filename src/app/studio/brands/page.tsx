import { BrandForm } from "@/components/account-controls";
import { StudioHeading } from "@/components/studio-shell";
import { requireAccount } from "@/server/auth";
import { verifyData, type BrandRow } from "@/server/db";

export default async function Brands() {
  const { client, user } = await requireAccount();
  const brands = verifyData(await client.from("brands").select("id, data, updated_at").eq("user_id", user.id).order("created_at").returns<BrandRow[]>()) ?? [];
  return <div className="studio-content narrow"><StudioHeading title="Brand kits" description="Apply the same logo, colors, and typography to your campaign files." />
    {brands.map((brand) => <BrandForm key={brand.id + brand.updated_at} existing={brand} />)}
    <BrandForm key={brands.length} /></div>;
}

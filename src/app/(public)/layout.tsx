import { Footer, PublicNav } from "@/components/marketing";
import { settings } from "@/lib/config";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <><PublicNav /><main id="main-content">{children}</main><Footer bundle={settings.bundleEnabled} /></>;
}

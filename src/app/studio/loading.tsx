import { LoaderCircle } from "lucide-react";

export default function Loading() {
  return <div className="studio-panel loading-panel" role="status"><LoaderCircle className="spin" size={20} /> Loading workspace…</div>;
}

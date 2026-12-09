import { BriefEditor } from "./project-studio";
import type { Brief } from "@/lib/schemas";

export function BriefPanel({ project, content, approved, active }: { project: string; content: Brief; approved: boolean; active: boolean }) {
  return approved ? <details className="editor-section"><summary>View or edit approved brief</summary><div>
    <BriefEditor project={project} content={content} approved active={active} />
  </div></details> : <BriefEditor project={project} content={content} approved={false} active={active} />;
}

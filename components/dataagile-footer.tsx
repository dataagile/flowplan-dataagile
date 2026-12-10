import { buildInfo } from "@/lib/build-info";

// DataAgile shell footer: version as in git (vX · short sha) and the source
// link the AGPL-3.0 §13 asks of a modified network service.
export function DataAgileFooter() {
  const b = buildInfo();
  const version = [b.version && `v${b.version}`, b.commit.slice(0, 7)].filter(Boolean).join(" · ");
  return (
    <footer className="da-footer">
      <span>{version}</span>
      <a href={b.repository} target="_blank" rel="noreferrer">código-fonte</a>
    </footer>
  );
}

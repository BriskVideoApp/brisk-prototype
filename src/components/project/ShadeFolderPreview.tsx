import type { ReactNode } from "react";

export function ShadeFolderPreview({ className, path, folders, children }: {
  className: string;
  path: readonly string[];
  folders: readonly string[];
  children?: ReactNode;
}) {
  return <section className={className} aria-label="Shade folder preview">
    <header>
      <h2 className="headings-xs-bold">Shade folders</h2>
      <p className="label-s">Test preview · No folders created in Shade</p>
    </header>
    <p className="label-s-semibold">{path.join(" / ")}</p>
    <ul aria-label="Expected Shade folders" className="label-s">
      {folders.map(folder => <li key={folder}>{folder}</li>)}
    </ul>
    {children}
  </section>;
}

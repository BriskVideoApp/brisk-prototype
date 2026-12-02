declare module "next/dist/compiled/node-html-parser/index.js" {
  interface ParsedElement {
    readonly text: string;
    readonly rawText: string;
    readonly structuredText: string;
    getAttribute(name: string): string | undefined;
    querySelector(selector: string): ParsedElement | null;
    querySelectorAll(selector: string): ParsedElement[];
    remove(): void;
  }

  export function parse(html: string, options?: { lowerCaseTagName?: boolean }): ParsedElement;
}

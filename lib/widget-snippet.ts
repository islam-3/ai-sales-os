// The line an owner pastes into their website (public/widget.js).
export function widgetSnippet(origin: string, slug: string): string {
  return `<script src="${origin.replace(/\/+$/, "")}/widget.js" data-business="${slug}" async></script>`;
}

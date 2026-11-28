/**
 * The Sweety mark (`assets/logo.svg`), used as the favicon when the guild has no icon. It follows
 * the browser's color scheme, so the bubble stays visible on dark tabs.
 */
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<style>.b{fill:#17151A}.l{fill:#EDE4D3}@media (prefers-color-scheme:dark){.b{fill:#EDE4D3}.l{fill:#17151A}}</style>' +
  '<rect class="b" x="8" y="26" width="84" height="60" rx="24"/>' +
  '<polygon class="b" points="22,78 16,97 42,84"/>' +
  '<rect class="l" x="22" y="54" width="46" height="7" rx="3.5"/>' +
  '<rect class="l" x="22" y="67" width="30" height="7" rx="3.5" opacity="0.6"/>' +
  '<g fill="#E8566E" stroke="#C9A055" stroke-width="4"><circle cx="33" cy="28" r="14"/><circle cx="67" cy="28" r="14"/></g>' +
  '<path d="M47 26 Q50 21 53 26" fill="none" stroke="#C9A055" stroke-width="4" stroke-linecap="round"/>' +
  '</svg>';

export const SWEETY_ICON = `data:image/svg+xml,${encodeURIComponent(SVG)}`;

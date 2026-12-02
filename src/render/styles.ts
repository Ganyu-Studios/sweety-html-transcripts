/**
 * Page styles written into the transcript, around the components.
 *
 * Messages off screen skip layout and paint (`content-visibility: auto`), which halves the work of
 * showing a long transcript. They take an estimated height (only the height: the width comes from
 * the page) until they are first shown, then keep their real one. The first messages always render,
 * since they are on screen at load and checking them would only delay the first paint. So do the
 * last ones, so the end of the page is where it looks to be (`END_KEY_SCRIPT` in scripts.ts handles
 * the End key).
 */
export const STYLES = `body { margin: 0; min-height: 100vh; }
discord-messages { min-height: 100vh; }
discord-messages > discord-message { content-visibility: auto; contain-intrinsic-size: auto none auto 100px; }
discord-messages > discord-message:nth-child(-n + 10),
discord-messages > discord-message:nth-last-child(-n + 20) { content-visibility: visible; }
.sweety-footer { display: flex; flex-direction: column; align-items: center; gap: 8px; margin: 24px 16px 0; padding: 20px 0 32px; border-top: 1px solid #3f4147; text-align: center; font-size: 14px; line-height: 1.4; color: #b5bac1; }
.sweety-footer p { margin: 0; }
.sweety-footer-brand { font-size: 12px; color: #949ba4; }
.sweety-footer-brand a { display: inline-flex; align-items: center; gap: 6px; vertical-align: bottom; color: inherit; font-weight: 600; text-decoration: none; }
.sweety-footer-brand a:hover { color: #dbdee1; text-decoration: underline; }
.sweety-mark { flex: none; }
.sweety-mark .b { fill: #EDE4D3; }
.sweety-mark .l { fill: #17151A; }
discord-messages[light-theme] .sweety-footer { border-color: #e1e2e4; color: #4e5058; }
discord-messages[light-theme] .sweety-footer-brand { color: #5c5e66; }
discord-messages[light-theme] .sweety-footer-brand a:hover { color: #060607; }
discord-messages[light-theme] .sweety-mark .b { fill: #17151A; }
discord-messages[light-theme] .sweety-mark .l { fill: #EDE4D3; }`;

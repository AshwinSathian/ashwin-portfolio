// Project slug → slugs of posts written about it (files in src/content/writing).
// Only posts that are about the project itself, not ones that mention it in passing.
export const PROJECT_POSTS: Record<string, string[]> = {
  weir: ["three-gaps-in-a-caching-layer-and-the-go-library-i-built-to-close-them"],
  "ngx-runtime-i18n": [
    "runtime-i18n-for-angular-done-right-ngx-runtime-i18n",
    "why-ngx-runtime-i18n-treats-the-active-language-as-a-signal-not-an-observable",
  ],
  "better-auth-mongoose": ["why-better-auths-mongodb-adapter-cant-populate-a-mongoose-ref"],
  wayfarer: ["what-a-browser-tab-wont-let-an-api-client-do"],
  coil: ["coils-3d-board-is-pinned-to-the-page-by-its-projection-matrix"],
  minefield: ["a-minesweeper-hint-can-be-true-and-still-not-show-you-why"],
  nonet: ["every-move-in-nonet-is-a-list-of-cells-before-and-after"],
  typester: ["past-60-wpm-faster-typists-get-shorter-runs-in-typesters-rush"],
  jig: ["a-coding-agents-hardest-skill-is-stopping"],
  "humanize-writing-skill": [
    "the-ai-tells-moved-my-tool-for-avoiding-them-hadnt",
    "why-humanize-my-writing-tools-dont-work",
  ],
};

/** The project a post is about, if any. */
export function projectForPost(postSlug: string): string | undefined {
  return Object.keys(PROJECT_POSTS).find((slug) => PROJECT_POSTS[slug].includes(postSlug));
}

# Add images: design and plan (2026-12-14)

Action item B. Tool `add-images` (Max, category `ai`). Adds stock photos to slides from the
slide's content and the user's context, placed in free space and cropped to fit. Coordinator
decisions are final: v1 source is Pexels (free licence, no attribution required, photos only),
fetched only through our gateway; AI image generation later behind the same `ImageSource`
interface (not built).

## Flow (two clicks with the defaults)

1. Drop a deck. Options card: slides (all), Customise disclosure (closed): context box
   ("company sells solar panels in India, calm professional style", at most 300 characters)
   and pictures per slide (1 or 2). Button **Find pictures**.
2. Worker: rules first, per chosen slide: skip slides with no text (`noTopic`), with a large
   picture already (`hasPicture`: one picture over 15% of the slide), with no free space
   (`noRoom`) or too busy (`busy`: over 30 shapes). For the rest, the free places (`right`,
   `left`, `banner`) are computed. Then one AI task `addImages` (text only, `fast` tier,
   batches of 6 slides) per slide: `useImage`, 1 to 3 short search queries, `placement` (one
   of the offered ones), alt text, a short reason. Checks: queries 1 to 6 words, letters only
   (no digits, URLs, e-mails, quotes), no slide numbers or names that are only in the deck
   (a query word must not be a capitalised word of the slide that is not a common word);
   alt text 5 to 180 characters, no markup. A refused answer is asked again once (the shared
   `askItems` repair), then listed under Need your call.
3. Page: for each planned picture, `POST /v1/images/search` with the first query (the next
   query when it finds nothing): up to 4 candidates with thumbnails. Review: one row per
   picture with thumbnails as radio buttons (first selected), "No picture", and a search box
   to try other words. Button **Add N pictures**.
4. Page fetches each chosen photo (`POST /v1/images/photo`, 1600 px wide JPEG) and the worker
   inserts it: `addPicture` (new engine op) at the planned box, cropped to fill (`srcRect`,
   centred), alt text set, and a line `Photo: <name> on Pexels` appended to the slide's
   speaker notes (`setNotes` with new `append: true`, existing notes untouched). Verified
   against the original (`verifyEdit` with new `expectedPictures` and `expectedNotes`): every
   original shape, text and part unchanged, only the pictures, their media parts and the notes
   line added. A failure leaves that slide unchanged and is listed in plain words.

## Placement (rules, `packages/tools/src/ai-tools/image-placement.ts`)

- Obstacles: every visible slide shape (empty placeholders that do not show in the show are
  free space; footers count), the drawn text area from the fit estimate (`fitSnapshot`, so
  text that already overflows its box is avoided), and layout/master pictures and shapes the
  slide shows (not full-slide backgrounds). Each grows by a gap (2% of the short side).
- Margins: the title's left and right edges when it sits 2% to 12% in from the edge, else 5%
  of the short side. Works on 16:9, 4:3, portrait and any size.
- Free rectangles: the largest empty rectangle inside each region (right half, left half, a
  full-width band at the top or bottom), searched over obstacle edges. Size rules: each side
  at least 18% of the short side, area at least 6% of the slide; aspect clamped (side 0.6 to
  1.8, banner 2.2 to 5) keeping the box against the outer margin.
- Text is never moved or resized; if no place fits, the slide is skipped (`noRoom`). A second
  picture per slide uses the remaining free places.
- Crop: the box is fixed; `srcRect` crops the photo evenly to the box's aspect (cover).

## Gateway (`apps/ai-gateway/src/images.ts`)

- `POST /v1/images/search` `{ query, orientation? }` → `{ photos: [{ id, width, height,
  photographer, alt, thumb: data:image/jpeg;base64 (320 px), src }] }`, at most 4.
- `POST /v1/images/photo` `{ src }` → JPEG bytes (`?auto=compress&cs=tinysrgb&fm=jpg&w=1600`).
- Modes: closed 402 `AI_NOT_SWITCHED_ON`; dev needs the dev token; pass needs an active pass
  with Max (`PLAN_TOO_LOW` else). `PEXELS_API_KEY` missing: 503 `IMAGES_UNAVAILABLE`, and
  `GET /v1/health` says `images: false` so the page shows "coming soon" and calls nothing.
- Usage: a search reserves a run of task `addImages` with 0 tokens in the pass's usage window,
  so the AI call and the searches of one session are one run (20 minute run window).
- Limits: origin allow-list; per-IP token bucket; per pass (or per IP in dev) 60 searches and
  120 photos an hour; global upstream cap `PEXELS_HOURLY_CAP` (default 180, Pexels allows 200 an
  hour) → 429 `IMAGES_BUSY`. Search results cached 15 minutes in memory (cache hits do not
  count against the upstream cap).
- No open proxy: only `https://api.pexels.com/v1/search` and `https://images.pexels.com/photos/
  <digits>/<file>.(jpg|jpeg|png|webp)`; redirects refused; content type must be image/jpeg,
  png or webp and match the bytes; photo at most 3 MB, thumbnail 150 KB, API JSON 512 KB;
  10 s timeouts. Queries: 2 to 80 characters, letters, spaces and hyphens; a short blocklist of
  adult and violent words (Pexels has no safe-search switch; its library is curated).
- Only the short query goes to Pexels; slide text goes only to our AI task, as with the other
  tools. The page says so.

## Engine (`packages/pptx-core`)

- `addPicture { slide, bounds, image: { data (base64), contentType: image/jpeg|png }, srcRect?,
  altText, name? }`: new media part `/ppt/media/imageN.<ext>`, slide relationship, `p:pic` on top
  of the slide with `noChangeAspect`, crop and alt text. Bytes must match the content type.
- `setNotes` gains `append`: new paragraphs after the existing ones (formatting kept).
- `verifyEdit` `expectedPictures`: slide → pictures added (bounds, crop, alt text, media bytes
  equal, new media part only).

## Web

`/tools/add-images` on `ToolPage` + its own `AddImagesTool` (worker jobs `ai` with
`tool: 'images'` and `imagesApply`), catalogue entry (Max, `ai`), page copy and JSON-LD, Slidey
catalogue, sitemap (from the catalogue), pricing Max bullet, About "Where AI is used", usage
meter, e2e with a mocked gateway (search, photo, health `images: true`), screenshots light/dark.
CSP unchanged: thumbnails are `data:` URLs and photos arrive as bytes.

## Plan

1. Engine: `addPicture`, `setNotes append`, `expectedPictures` (tests first).
2. Tools: placement, `planImages` (AI task, prompt catalogue, `ImageSource`), `addImagesToDeck`
   (tests across 16:9, 4:3, portrait; FakeProvider).
3. Gateway: task plan, images endpoints (fake Pexels; SSRF, size/type, gating, usage), allow-list.
4. Web page, catalogue and copy; unit + e2e; screenshots.
5. Docs (gateway endpoints and secret, payments secret table, Pexels note), workflows
   (`PEXELS_API_KEY` pushed by `deploy-ai-gateway.yml`). Render check with LibreOffice.

User action after merge: free key at pexels.com/api, GitHub secret `PEXELS_API_KEY`, redeploy
the gateway (`deploy-ai-gateway.yml`, then `check-ai-gateway.yml`).

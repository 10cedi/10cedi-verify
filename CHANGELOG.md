# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Copy link on working Xtream results**: On Bulk and Bulk import, each working row has a button that copies the whole login as one `get.php` link ending in `type=m3u_plus`, ready to paste into VLC or another player
- **Retry failed**: On Bulk and Bulk import, one button checks only the failed logins again, and another only the ticked ones. The rest of the table stays as it is, and a row keeps its old answer until the new one arrives
- **Tick boxes on results**: Every row starts ticked. Copy results and Save to Mac leave out the rows that are unticked
- **Days left from and to**: Two boxes replace the fixed 30 and 90 day choices, and a menu shows, hides or picks out logins that have no expiry date
- **Failed rows open in the single tester**, as working ones do
- **The human check says why it failed**: When Cloudflare's box keeps failing, the page gives the reason in plain words with Cloudflare's own error codes and the number of tries, and says that the box is still trying. Before, it always said "Verification failed to load", whatever had happened
- **Open the right page from the Mac app**: An address ending in `#xtream` or `#stalker` opens Single on that type, one ending in `#single` opens it on the type used last, and one ending in `#bulk` opens Bulk import, with the cursor in the box ready to paste. See `docs/open-from-the-app.md`
- **Bulk import**: A new tab that takes a pasted list of already-decoded logins (Xtream links and Stalker portals/MACs, mixed) and splits them into ready-to-check batches of 50. It only parses and batches: it does not decode Base64, follow paste.sh links, or check anything. Xtream links are deduped (an account's `m3u` and `m3u_plus` lines collapse to one); Stalker MACs are grouped under each portal and deduped. Each batch has a Copy button and a "Load into checker" button that fills the bulk checker ready to run. Xtream and Stalker never share a batch. See `docs/bulk-import.md`

- **Check all on Bulk import**: One button checks every batch in turn, five logins at a time, into one results table for the whole list, with the same filters, sorting, Copy results and Save to Mac as the Bulk checker. Xtream and Stalker get a table each. Stop pauses, Carry on checks only what is left
- **Several portals in one Stalker run**: The Bulk import run covers every portal in the list, and the Stalker table gains a Portal column. Copy results, Save to Mac and opening a row use that row's own portal
- **Lines not used**: Bulk import lists the lines that look like logins but could not be used, with the reason for each
- **Moving through a long Bulk import list**: A small bar in the corner goes to the top, to the bottom, to any 50 rows of the results or to any batch, and shows where you are. The column names of a results table stay on screen while it scrolls
- **Tests for Bulk import**: 24 browser tests cover reading a list, checking it in one go and keeping it
- **Reddit Base64 bookmarklet**: A bookmark that collects the Base64 codes for links on a Reddit post or subreddit page and copies them, one per line, ready to paste into the Base64 tab. Past 25 codes a small box on the page asks whether to copy the first 25, all of them, or none. The install page is `/reddit-bookmarklet.html`, linked from the Base64 tab. See `docs/reddit-bookmarklet.md`
- **Several codes at once on the Base64 tab**: A paste of several codes gives a row for each link, each with its own Copy link and Open. Lines of ordinary words are left out and counted, a repeated code is shown once, several codes on one line are all read, a code broken over two lines is put back together, and a code that holds two links gets a row for each
- **A keyboard paste decodes straight away**: Pasting into the empty Base64 box with ⌘V, or over everything in it, now does what the Paste button does. When a browser will not let the Paste button read the clipboard, the message says to press ⌘V and the cursor is put in the box
- **Opened links are marked**: A decoded link that has been opened says "Opened" until the page is reloaded, so a long list shows which are done
- **Top and Bottom on the Bulk checker**: The ordinary Bulk checker gets the corner bar when its results run past two screens
- **Back where you were on Bulk import**: Leaving the Bulk import tab, for instance by opening a row in the single tester, and coming back lands where the list was left
- **Tests for the Base64 codes**: 14 browser tests in `tests/browser/test_codes.py` cover decoding several codes and the bookmarklet, and two more cover the bar on the Bulk checker

### Security

From the security check of 2026-12-30. Each item has a test in `tests/browser/test_edges.py`.

- **Checks connect only to the address that was judged**: A login check or channel list looked a server's name up twice, once to see that it was not a private address and once to connect. A name that changed its answer in between reached the private network, and up to 120 characters of what was there came back in the error. There is now one lookup, and the connection can only go to an address from it. A name that cannot be found is no longer let through, and more IPv6 forms that wrap an IPv4 address are recognised
- **Answers have a size limit and a real time limit**: A server could send an answer that never ended, or one packed small that unpacked huge, and fill the memory. It could also send an answer a byte at a time and hold a check open, because the time limit stopped once the first part arrived. Reading now stops at 8 MB (32 MB for a full channel list), and the time limit covers the whole answer. A Stalker check or channel list as a whole ends within 50 seconds
- **The human check page only returns to this site**: `/verify?returnTo=/.//example.com` passed the test for "a page on this site" and then opened the other website
- **"Load all channels" cannot be turned into a flood**: A portal that claimed a million channels was asked for 200 pages, and could redirect each request to someone else's website. Page requests no longer follow a redirect to another host, the list stops at the first empty page, and it shares the 50 second limit
- **The logo loader needs the human check**: `/api/image` fetched a picture for anyone who asked
- **A lost secret closes the site instead of opening it**: With no `HUMAN_COOKIE_SECRET`, every check was allowed without the human check. A production build now refuses checks until the secret is back. `SKIP_HUMAN_VERIFICATION=1` runs a private copy without the human check on purpose; `npm run dev` needs neither
- **The human check's pass belongs to one network**: The pass was only a signed time, so a copy of it worked from anywhere until it ran out. It now also records the network it was given to (the whole IPv4 address, or the first half of an IPv6 address) and is refused from any other. Changing network means passing the human check once more. Passes handed out before this change stop working
- **Content policy and referrer policy**: Pages may load scripts only from this site and Cloudflare's human check, and may connect and load pictures only from this site, so a page cannot send saved logins elsewhere. Other websites opened from the site learn its name at most
- **Formulas hidden behind a quote**: In Copy results, a server's value such as `"=HYPERLINK(…)"` was not marked as text, because only its first character was looked at
- **Plainer errors from the human check**: `/api/verify-human` no longer names a missing setting in its answer

### Fixed

- **An opened link is no longer told where the visitor came from**: Since Open stopped using "noreferrer" to stay inside the Safari web app, every opened website was sent CediCheck's address. Open now tells it nothing again, and still opens with a plain `window.open`
- **The bookmarklet no longer says "Copied" when nothing was copied**: It checks that the codes reached the clipboard. If the browser refuses, a box on the page offers a Copy button, and pressing it is a click the browser accepts
- **The bookmarklet and its install button cannot drift apart**: The install page now makes its button from `public/reddit-bookmarklet.js` instead of holding a second, shortened copy
- **A word stuck to the end of a code is no longer taken with it** by the bookmarklet
- **The jump menu names the batch that was chosen** when it is too near the end of the page to reach the top of the screen, and choosing the place already on screen goes back to its start

- **Open on the Base64 page is meant to stay in the Safari web app**: A decoded link should open in a second CediCheck window on the Mac instead of the default browser. The opened page still cannot reach back into CediCheck
- **Interrupted runs no longer fail good logins**: When a bulk run was stopped, or the human check ran out, a login whose answer was still arriving could be marked "Failed, Check failed." and was never checked again. It now stays "Not checked" and is checked when the run carries on
- **Bulk import keeps the list**: The pasted list stays when you switch tabs and after a reload, until Clear or Reset. Before, leaving the tab emptied it
- **Load into checker asks first**: Loading a batch into the Bulk checker asks before it replaces results that are still on screen
- **Bulk import reads more layouts**: A portal and its MAC on one line, a MAC written above its portal, links in quotes or with a comma after them, several links on a line, links without `http://`, MACs without separators, and a server with Username and Password lines under it. A Telegram, "Real URL" or picture link between a portal and its MACs no longer takes the MACs, and a long device ID is no longer read as a MAC
- **Stalker server that is down**: The reason says "Network error contacting the portal (ECONNREFUSED)." instead of "fetch failed"
- **Private addresses are refused**: Login checks and channel lists no longer contact addresses on a private network, including by redirect, the same as channel logos already did. `CHECK_ALLOW_PRIVATE_HOSTS` names hosts that are let through, for a copy of the site run at home
- **Phone screens**: The page no longer slides sideways on phones narrower than 397px. The four tabs sit closer together, and on the narrowest phones the tab row slides by itself
- **Small display faults**: A Stalker batch names its portal once; an expired login shows its date in the bulk table; after Load into checker the empty side says how many logins are ready; the human check is no longer asked for on the Base64 tab; batch lists can be scrolled from the keyboard
- **Dock icon**: Adding the site to the Dock in Safari, or to the Home Screen on an iPad, now uses the CediCheck logo instead of a plain letter "C"
- **Bulk runs carry on**: When the human check runs out in the middle of a bulk run, passing it again carries on with the logins that were not checked yet. Before, the run had to be started again from the top
- **Browsing channels**: The limit is 60 channel lists a minute instead of 20, and the page waits and tries again when it is reached instead of showing "Too many requests"
- **Play and copy links**: The channel list and its Play and copy links stay with the login that was checked, even if the form is edited afterwards
- **Reset forgets everything**: Reset now also clears the last checked login, password included, and the remembered category for each server. Both stayed in the browser's storage before
- **Expires today**: A login that ends today says "Expires today" instead of "0 days left", and "Today" in the bulk table
- **Web page instead of data**: When a server answers with a web page, the reason names the page (for example "502 Bad Gateway") instead of showing raw HTML

### Changed

- **Paste straight away**: On a computer, the address box has the cursor as soon as the Xtream or Stalker page opens, and when you come back to the window. A whole login fills the form wherever on the page it is pasted
- **Next.js 16 and React 19**: Upgraded from Next.js 14.2 and React 18. The security scanner now reports no known issues.
- **Node.js 26**: The site asks for Node.js 26.x by name instead of "20.9 or newer", so it only moves to a new major version when `package.json` says so. The Docker image uses 26 too
- **Lint**: Next.js 16 no longer lints during builds, so `npm run lint` runs ESLint directly, with a new `eslint.config.mjs`
- **Bot block file**: `middleware.ts` is now `proxy.ts`, the name Next.js 16 uses

### Bots

- **AI bots are refused**: Over 200 AI crawlers, assistants and agents, and common scraping tools, get a 403 on every page and check. The list is in `lib/bots.ts`
- **robots.txt**: Tells AI bots, and every other bot, to stay out. Google, Bing and a few other search engines may fetch a page only so they read the instruction not to list the site
- **No-AI signals**: Every page says not to list, cache, preview or use it for AI, in a header and in the page itself, and carries the EU text and data mining opt-out

### Single login

- **Paste into any box**: A whole login pasted into Username, Password or MAC address now fills the form, the same as the address box

### Look

- **iPad**: The login links in the bulk table take a tap across a 44px tall area
- **Light mode**: The green text is slightly darker so it passes the contrast guideline

### Housekeeping

- **Browser tests**: The tests are saved in `tests/browser`, with one script to run them all
- **Code-style check**: The existing errors are fixed and builds no longer skip the check
- **Docs**: Placeholder email addresses and the old folder list are gone from the README, SECURITY, CONTRIBUTING and CODE_OF_CONDUCT files

### Security

- **Channel logos**: The logo loader (`/api/image`) now passes on real images only, never web pages, and tells the browser not to run them. Before, a crafted link to it could run another site's script as CediCheck and read the saved login
- **Public addresses only**: The logo loader checks where a name really points, and every redirect, before it fetches, so it can no longer be aimed at private network addresses. Downloads stop at 5 MB
- **Human check page**: `/verify` only returns to pages on this site. Links such as `/verify?returnTo=//example.com` no longer forward to another website. Its text now gives the real time before the next check
- **Browser protections**: Other sites cannot show CediCheck inside a frame, and search engines are told not to list it

### Removed

- **Reddit fetcher**: The unused `/api/fetch-reddit` address is gone

### Fixed

- **Big bulk checks**: The server now allows 120 checks a minute instead of 30, and the page waits and tries again when it reaches the limit, instead of marking good logins as failed
- **Base64 accents**: Accents and symbols such as é and ₵ now decode correctly

### Single login

- **Paste a whole login**: Pasting an Xtream link, or a Stalker portal address with its MAC address, into the address box fills every field and switches to the right page. The formats are in `docs/paste-a-login.md`

### Privacy

- **Logins stay out of the logs**: Xtream checks no longer write the username and password to the server logs

### Stalker checks

- **Dead logins fail**: A Stalker login with no expiry date and no channels now counts as failed instead of working
- **No channel list**: The page says so when a portal sends no channel list

### Save to Mac

- **Save to Mac button**: On a Mac, sends the logins on screen to the CediCheck Mac app, or downloads them as a file. The format is in `docs/save-to-mac.md`
- **Tags**: After a single check, channel groups can be marked as tags, and Save to Mac sends their names with the login. 24/7 groups cannot be marked
- **Failure reason**: Failed logins are sent with the reason shown on the page

### Bulk to single

- **Open a working login**: Clicking a working row in the bulk results fills in the single form
- **Bulk results stay**: Checking a single login no longer clears them

### Play channels

- **Play button**: Opens an Xtream channel in VLC on iPad and iPhone, or in IINA on Mac

### Redesign

- **New look**: Form on the left, results on the right, Geist fonts, dark, light and auto color modes, TV logo with the cedi sign
- **iPad layouts**: Side by side when sideways; upright, bulk puts the form above a full-width table
- **Single result**: Days left as the main number, a working or failed marker, connections shown as a bar
- **Bulk**: Filter by status and expiry, sort menu on phones, passwords no longer shown in the table
- **Copy**: Copies a table for Excel or Google Sheets instead of JSON
- **Expired logins**: A login whose expiry date has passed now counts as failed
- **Human check**: Drawn again whenever it is needed or the color mode changes, and its one-time token is sent only once
- **Fixed**: Xtream logins the server rejects, or marks as banned, disabled or expired, no longer show as working
- **Fixed**: Paste in Base64 encode mode ran before the text arrived

### Rebrand

- **Renamed to CediCheck**: New name in the page title, heading, docs and package metadata
- **Removed old branding**: Zone New logo banner and icon replaced with a simple built-in icon
- **Links**: GitHub links now point to 10cedi/10cedi-verify; the Feedback link is removed

### Added

**Base64 Encode/Decode Toggle:**

- **Dual Mode Support**: Added segmented control to switch between Decode and Encode modes
- **Base64 Encoding**: Encode text and URLs to Base64 format
- **Multi-URL Support**: Handle multiple URLs (one per line) with individual validation
- **URL Validation**: Validates each line as a proper URL before encoding
- **Smart Paste in Encode Mode**: Auto-detects URLs and offers to encode immediately
- **Error Line Reporting**: Reports specific line numbers for invalid URLs
- **URL-Safe Base64**: Uses URL-safe encoding (replaces + with -, / with _)
- **Paste.sh Compatibility**: Optimized for encoding paste.sh links

### Changed

**Base64 UI Improvements:**

- **Dynamic Labels**: Input/output labels change based on selected operation
- **Contextual Placeholders**: Different placeholder text for decode vs encode modes
- **Conditional Validation**: Color-coded validation only shown in decode mode
- **Operation-Aware Buttons**: Primary action button shows "Decode" or "Encode" based on mode

**Encode Mode - Paste.sh Only:**

- **Strict URL Validation**: Encode mode now only accepts paste.sh URLs
- **User Guidance**: Clear error messages guide users to paste their content to paste.sh first
- **Smart Paste Detection**: Warns users when non-paste.sh URLs are pasted in encode mode
- **Link to paste.sh**: Help tooltip includes direct link to paste.sh service

## [3.1.2] - 2026-04-18

### Changed

**UI Cleanup:**
- **Removed Empty State Section**: Eliminated the "Ready for input" placeholder that created excessive vertical gap
- **Cleaner Layout**: Reduced visual clutter in Base64 mode
- **Better Space Efficiency**: More compact UI without the empty state banner

## [3.1.1] - 2026-04-18

### Changed

**UI/UX Polish:**
- **Sleeker Empty State**: Removed emoji, replaced with minimalist "Ready for input" text
- **Cleaner Visual Design**: Dashed border separator, uppercase typography, reduced padding
- **Consistent Styling**: Unified spacing and color scheme

**Documentation & Attribution:**
- **Updated Author**: Changed from "Zone New Team" to "kidpoleon <kidpoleon@proton.me>"
- **Updated LICENSE**: Copyright now reads "kidpoleon (kidpoleon@proton.me)"
- **README Updates**: 
  - Version bump to v3.1
  - Removed Reddit integration references
  - Updated feature descriptions to match current functionality
  - Fixed license attribution

**Vercel Analytics & Speed Insights:**
- **Enabled by Default**: Analytics and Speed Insights now active unless explicitly disabled
- **Opt-out Model**: Set `NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS=0` or `NEXT_PUBLIC_ENABLE_VERCEL_SPEED_INSIGHTS=0` to disable
- **Updated .env.example**: Documentation reflects new default behavior
- **Updated layout.tsx**: Changed logic from opt-in to opt-out

### Technical

- Updated `package.json` author field
- Updated `.env.example` header to v3.1
- Updated `layout.tsx` metadata and analytics logic
- Cleaned empty state component (removed emoji, streamlined design)

## [3.1.0] - 2026-04-18

### Added

**Smart Base64 Decoder with Full UX Enhancements:**

- **Smart Paste Detection**: Automatically detects if clipboard contains URLs vs Base64
- **URL Type Detection**: Recognizes Xtream/Stalker URLs and suggests correct mode switch
- **Auto-Trim Whitespace**: Automatically removes extra spaces and newlines from pasted text
- **Color-Coded Validation**: Real-time visual feedback (green=valid, yellow=partial, red=invalid)
- **Validation Status Indicator**: Text feedback showing "Valid Base64 - ready to decode" etc.
- **First-Time User Onboarding**: Helpful hint tooltip for new users with dismiss button
- **Empty State Illustration**: Visual guidance when no input is present
- **Full ARIA Support**: Complete accessibility labels, roles, and live regions
- **Enhanced Focus Indicators**: Color-coded focus rings matching validation state
- **Keyboard Shortcuts**: Ctrl+Enter to decode with visible hint

### Technical

- Added state: `validationStatus`, `detectedType`, `isFirstTimeUser`, `showHint`
- Added effects: first-time detection, smart validation
- CSS animations: `fadeInSlide`, color-coded focus states
- localStorage: `zone_checker_base64_used` for first-time tracking

## [3.0.5] - 2026-04-18

### Changed

**Schneidermann's Golden Rules of Interface Design Implementation:**

1. **Consistency** - Unified button styling and behavior patterns
2. **Shortcuts** - Added Ctrl+Enter keyboard shortcut for power users
3. **Feedback** - Enhanced toast notifications for all user actions
4. **Closure** - Visual feedback when decode completes successfully
5. **Error Handling** - Clear, actionable error messages with recovery options
6. **Reversal** - Clear button provides easy reset with confirmation toast
7. **Control** - Users have explicit control via keyboard and mouse
8. **Memory Load** - Dynamic button reduces cognitive load ( Paste → Decode )

**UI Improvements:**
- **Dynamic Primary Button**: Shows "Paste" when empty, "Decode" when filled
- **Removed Redundant Decode Button**: Single primary action reduces confusion
- **Keyboard Shortcuts**: Ctrl+Enter to decode (power user feature)
- **Auto-focus**: Input field auto-focused on Base64 mode selection
- **Tooltips**: Added title attributes for accessibility and guidance
- **Clear Button**: Only enabled when there's content to clear

### Technical

- Updated `smartPasteAndDecode()` to set `hasInput` state
- Added `onKeyDown` handler for Ctrl+Enter shortcut
- Simplified button layout (2 buttons instead of 3)
- Enhanced toast feedback for all actions

## [3.0.4] - 2026-04-18

### Removed

- **Reddit Integration Removed**: Completely removed "Fetch from Reddit" and "Open Reddit" functionality
- Reddit API access is permanently blocked by Reddit's anti-bot measures
- All Reddit-related state variables, functions, and UI elements removed

### Changed

- **Simplified Base64 Decoder UI**: Cleaner interface with only essential buttons
- **Smart "Paste & Decode" Button**: New primary action that pastes from clipboard and auto-decodes if valid Base64
- **Updated Placeholder**: Simple, clear instruction "Paste Base64 string here (starts with aHR0, ends with =)"
- **Cleaner Output**: Removed Reddit metadata display from decoded output

### Technical

- Removed: `fetchRedditPost()`, `openRedditForManualCopy()`, `hasRedditUrl`, `redditBase64List`, `redditMeta`, `fetchingReddit`
- Added: `smartPasteAndDecode()` for combined paste+decode action
- Simplified Base64 mode state management

## [3.0.3] - 2026-04-18

### Changed

- **Reddit Fetch Fallback**: When Reddit API is blocked, app now offers to open the post in a new tab
- **Manual Copy Helper**: Added "Open Reddit ↗" button for easy access to manually copy Base64 text
- **Improved UX**: Clear instructions shown when automatic fetching fails
- **Better Error Messages**: Step-by-step guide for manual Base64 extraction

### Technical

- Added `openRedditForManualCopy()` helper function
- Updated Fetch button to detect API failures and offer manual fallback
- Added confirmation dialog before opening external link
- Maintains API attempt first (in case Reddit unblocks in future)

## [3.0.2] - 2026-04-18

### Fixed

- **Reddit API 403 Error**: Resolved "Access denied" error when fetching Reddit posts
- **Old Reddit Domain**: Automatically converts URLs to `old.reddit.com` for better API access
- **Enhanced Headers**: Added browser-like headers (Accept-Language, Referer, Origin, Sec-Fetch, etc.) to bypass Reddit's blocking
- **Fallback Logic**: If old.reddit.com fails, automatically tries www.reddit.com as backup
- **Better Error Messages**: More descriptive errors explaining Reddit's API restrictions and suggesting alternative approaches

### Technical

- Added `fetchRedditJson()` helper with realistic browser headers
- Updated `cleanRedditUrl()` to convert domains to old.reddit.com
- Implemented try/catch with fallback between old and www domains
- Added proper timeout handling for both fetch attempts

## [3.0.1] - 2026-04-18

### Changed

- **Proactive Verification**: Turnstile widget now appears immediately on page load when verification is required, instead of redirecting to a separate verify page
- Improved UX flow - users can see verification status before attempting to use features
- Reduced friction - no jarring redirects between pages

### Added

- New `/api/check-verification` endpoint for checking verification status on mount
- Inline verification banner with Turnstile widget integrated directly into main UI
- CSS styling for verification banner (mobile-responsive)
- Real-time verification feedback with success toast notification

### Technical

- Moved from redirect-based to inline verification pattern
- Added verification state management in main page component
- Turnstile callbacks now handled via window object for inline widget

## [3.0.0] - 2026-04-18

### 🎉 Major Release - Professional Edition

### Added

#### Base64 Decoder & Reddit Integration
- **Smart Base64 extraction** from messy/encoded input
- **Reddit API integration** - fetch and decode credentials directly from Reddit posts
- **Metadata extraction** - display Reddit post author (`u/username`) and timestamp
- **Short link support** - resolves `reddit.com/r/*/s/*` and `redd.it/*` URLs
- **Multiple Base64 detection** - handles posts with multiple encoded strings
- **URL extraction** from decoded Base64 content
- **paste.sh integration** - direct link opening from decoded URLs

#### UI/UX Improvements
- **Toast notification system** with 4 types: success, error, warning, info
- **Mobile-first responsive design** - improved touch targets and layouts
- **Loading states** - spinner animations for async operations
- **Paste button** - direct clipboard access for quick input
- **Conditional Fetch button** - appears only when Reddit URL detected
- **Professional color-coded feedback** - green/red/yellow/blue toast states

#### API Enhancements
- **`/api/fetch-reddit`** endpoint with:
  - Rate limiting (10 requests/minute per IP)
  - Short link resolution
  - Comprehensive error handling with specific HTTP status messages
  - Author and timestamp metadata extraction
- **Improved error messages** for all API routes
- **Better timeout handling** with AbortController

#### Developer Experience
- **Comprehensive `.gitignore`** with IDE, OS, and tool patterns
- **Professional `.dockerignore`** optimized for build context
- **`.env.example`** template with detailed documentation
- **New npm scripts**: `typecheck`, `clean`
- **Enhanced package.json** with metadata, engines, and keywords
- **Professional folder structure** with `src/`, `tests/`, `docs/`, `scripts/`

### Changed

- **README.md** completely rewritten with:
  - Professional badge headers
  - Table-based documentation
  - Flow diagrams
  - Better navigation and structure
  - Comprehensive troubleshooting guide
- Updated all documentation files for v3.0 branding

### Security

- Enhanced rate limiting across all protected endpoints
- Improved error handling to prevent information leakage
- SSRF protection verification on all external fetch operations

## [2.0.0] - 2026-01-17

### Added

- Cloudflare Turnstile human verification gate for `/api/check/*` and `/api/playlist/*`
- `/verify` page and `/api/verify-human` endpoint
- Signed HttpOnly "human verified" cookie (5 minute TTL) to reduce abuse
- Turnstile callbacks for error/expired/timeout UX
- Additional hardening on verification endpoint (rate limit + client header gate)
- Docker Compose support
- SSRF/rate-limit hardening for `/api/image`
- In-memory per-IP rate limiting for `/api/check/*` and `/api/playlist/*`
- Bulk sorting improvements using `expiryTs`

### Changed

- Improved verify flow UX (centered, themed UI) and abort in-flight bulk requests when verification is required
- Vercel Analytics and Speed Insights are now opt-in via `NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS=1` and `NEXT_PUBLIC_ENABLE_VERCEL_SPEED_INSIGHTS=1`
- Stalker expiry date output is now stable and sortable

## [1.0.0] - 2025-12-29

### Added

- Initial public release with Xtream Codes and Stalker/MAG portal support
- Single and bulk credential validation modes
- Playlist viewer with categories and channels
- Basic UI with credential input and results display

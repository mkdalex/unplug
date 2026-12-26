# Unplug

Built with Claude :)

A browser extension (Chrome, Edge, Firefox) that removes distracting and addictive elements from YouTube, Reddit, X, and LinkedIn. Take back control of your attention.

## Why Unplug?

Unplug isn't a site blocker. You're not trying to quit YouTube or Reddit — you just don't need the algorithm constantly feeding your subconscious with recommended videos, trending topics, shorts, and engagement bait every time you open a page.

Every thumbnail, every "Up next" sidebar, every trending carousel is designed to hijack your attention and pull you deeper. Unplug strips all of that away so you can use these sites on your own terms — search for what you came for, watch it, and leave.

Pair it with an ad blocker like [uBlock Origin](https://addons.mozilla.org/en-US/firefox/addon/ublock-origin/) and you get a clean, quiet browsing experience with zero noise.

## What It Does

Unplug gives you granular control over which UI elements appear on YouTube, Reddit, X, and LinkedIn. Toggle off the parts you don't want — recommendations, shorts, comments, trending, engagement buttons — and keep the parts you actually use.

## Features

### YouTube

| Feature | What It Does |
|---------|-------------|
| **Homepage Feed** | Hides the recommendation grid on the home page |
| **Shorts** | Removes the Shorts shelves (search results included), the sidebar link, and individual Shorts in feeds. Visiting a `/shorts/` link directly redirects to the normal video player instead. |
| **Sidebar Recommendations** | Hides the "Up next" video list on the watch page |
| **Topic Chip Bar** | Removes the filter bar at the top of the feed (Gaming, Music, etc.) |
| **Grayscale Thumbnails** | Strips color from thumbnails to reduce visual pull |
| **Clickbait Filter** | Scores video titles using heuristic analysis (ALL CAPS, emoji spam, sensational phrases) and dims videos that exceed the threshold, including in the "Up next" column. Adjustable sensitivity (low / medium / high). Also factors in channel reputation and thumbnail analysis. Acronyms like NASA or BBC NEWS don't count as shouting. |
| **Comments** | Hides the entire comment section |
| **Subscribe / Like / Dislike / Share** | Hides individual action buttons under the video |
| **Notification Bell** | Removes the bell icon from the top bar |
| **Create Button** | Hides the upload/create button |
| **End Screen Cards & Video Wall** | Removes overlay cards and the end-of-video recommendation grid |
| **Autoplay** | Turns autoplay off on every video and hides the switch |
| **AI Summary** | Hides YouTube's AI-generated video summaries |
| **Merch & Info Cards** | Removes merch shelves, donation prompts, and info panels |
| **Live Chat** | Hides the live chat panel on streams |
| **Channel Info** | Options to hide channel profile pic, name, and subscriber count |
| **Explore / Trending** | Removes Explore and Trending links from the sidebar |

### Reddit

| Feature | What It Does |
|---------|-------------|
| **Home Feed** | Hides the feed on the home page. Subreddits, Popular and search are left alone |
| **Promoted Posts** | Removes sponsored/promoted posts and ads |
| **Trending Today** | Hides the trending news carousel |
| **Recommended Communities** | Removes "Communities you might like" suggestions |
| **Right Sidebar** | Hides the entire sidebar |
| **Popular Tab** | Removes the Popular link from navigation |
| **Chat** | Hides the chat button and panel |
| **Notifications** | Removes the notification icon |
| **Create Post** | Hides the create post button |
| **Comments** | Hides comment sections on posts |
| **Voting** | Removes upvote/downvote buttons and counts |
| **Awards** | Hides award buttons |
| **Share Button** | Removes the share button on posts |
| **Related Posts** | Hides "More posts like this" sections |
| **Join Buttons** | Removes join/leave community buttons |
| **Login / Signup Nags** | Hides login walls, signup prompts, and "Get the app" banners |
| **Grayscale Images** | Strips color from post images |

### X / Twitter

| Feature | What It Does |
|---------|-------------|
| **Always Stay on Following** | Switches you to the Following tab whenever X puts you on "For You" — the actual fix, since hiding the tab alone doesn't stop X putting you back there. Note it keeps enforcing this, so clicking "For You" yourself will bounce you back; turn it off to browse For You. |
| **For You Tab** | Hides the algorithmic tab on the home timeline (cosmetic — it doesn't switch feeds on its own). Profile, Explore and Notifications tabs are untouched |
| **Trending / Today's News** | Removes the trending and news sidebar modules |
| **Who to Follow** | Removes follow suggestions |
| **Premium / Verified Upsells** | Hides subscription and verification nags |
| **Engagement Counts** | Hides like / repost / reply / view numbers, leaving the buttons usable |
| **Replies** | Hides the replies under the post you opened. If that post is itself a reply, the thread above it stays |
| **Left Sidebar** | One toggle hides the whole nav, or expand it to pick individually: Home, Explore, Notifications, Chat, Grok, History, Creator Studio, Premium, Communities, Bookmarks, Profile, More, and the Post button |
| **Notification Badge** | Hides the unread count pip without hiding the Notifications item itself |
| **Grayscale Images** | Strips color from post images |

### LinkedIn

| Feature | What It Does |
|---------|-------------|
| **Always Sort Feed by Recent** | Switches the feed off LinkedIn's algorithmic "Top" ranking and onto Recent every time you open it — LinkedIn quietly puts you back otherwise. Pick Top yourself and it leaves you there until you next open the feed. |
| **Posts Resurfaced by Reactions** | Hides posts that only reached you because someone in your network liked or commented on them ("Jane Doe likes this"). Genuine reposts are left alone. |
| **Promoted Posts** | Removes sponsored posts from the feed |
| **Suggested Posts** | Removes algorithmically injected "suggested" content |
| **Whole Home Feed** | Hides the feed entirely, leaving search, jobs and messaging |
| **"Start a Post" Box** | Hides the composer at the top of the feed |
| **LinkedIn News** | Removes the "Today's top news" module from the right rail |
| **Add to Your Feed** | Removes follow and page suggestions |
| **Premium Upsells** | Hides Premium nags in the sidebar |
| **Try Premium Button** | Hides the Premium button in the nav bar |
| **Sidebar Ads** | Removes the right-rail ad units |
| **Games** | Hides the Queens / Pinpoint / Tango puzzle shelf |
| **Profile Card** | Hides your profile summary in the feed's left rail |
| **Profile View Stats** | Hides the "X profile views" counter |
| **Nav Bar** | One toggle hides every nav destination, or expand it to pick individually: Home, My Network, Jobs, Messaging, Notifications, Me, For Business |
| **Notification Badges** | Hides the red unread count pips without hiding the nav items |
| **Reaction & Comment Counts** | Hides the numbers, leaving the buttons usable |
| **Like / Comment / Repost Bar** | Hides the action bar under posts |
| **Comments** | Hides comment sections |
| **Messaging Bubble** | Removes the chat overlay pinned to the bottom-right (older LinkedIn layout; see Known Limitations) |

Jobs and Messaging are left alone by default — only the algorithmic and
dopamine layer is switched on out of the box.

### General

- **Custom Element Picker** — click "Point at something to hide it," then click anything on the page to hide it permanently, for anything the built-in toggles don't cover. Widen or narrow the selection with the arrow keys, press Enter to hide, and undo from the toast. Saved elements can be renamed, paused without deleting, and previewed on hover. A pick that would hide more than 30 elements asks for confirmation.
- **Per-site settings** — each site's toggles are independent
- **Auto-detect** — popup automatically switches to the tab matching the site you're on
- **Show everything again** — one click shows a site exactly as it comes, and "Put it all back" restores your configuration
- **Backup & restore** — "Back up or restore" in the popup opens a page where you can download your settings and picked elements as a file and restore them on another browser. It also clears the clickbait filter's channel memory, or resets everything
- **Instant apply** — changes take effect immediately without refreshing the page

## Installation

Unplug is Manifest V3 and runs on Chrome, Edge, and Firefox 140+.

### From Firefox Add-ons (AMO)
*Pending review* — link will be added once approved.

### Manual — Firefox (temporary)
1. Clone or download this repo
2. Open Firefox and go to `about:debugging#/runtime/this-firefox`
3. Click "Load Temporary Add-on"
4. Select `manifest.json` from the project folder

### Manual — Chrome / Edge
1. Clone or download this repo
2. Open `chrome://extensions` (or `edge://extensions`)
3. Enable "Developer mode" (top right)
4. Click "Load unpacked" and select the project folder

## Early Development

This is an early version. The extension works well on YouTube, Reddit, X, and LinkedIn but there's more to come.

### Planned
- **More sites** — Instagram, TikTok web, and other attention-hungry platforms
- Additional toggles for existing sites as they update their UI

### Known Limitations
- These sites change their DOM frequently — some selectors may break and need updating. X is the most volatile of the four
- Some toggles find things by their English text (X's sidebar modules, LinkedIn's sort menu and sidebar headings), so on a site set to another language they may do nothing. Stay on Following on X falls back to the tabs' positions
- Old Reddit (old.reddit.com) is a different design and isn't supported; the popup says so
- LinkedIn is moving accounts to a new page layout. The messaging bubble toggle only knows the old one
- Temporary add-on installs don't persist across browser restarts (use AMO version once approved)
- Desktop only — not designed for mobile browsers

## How It Works

The extension uses CSS attribute selectors driven by `data-unplug-*` attributes on the `<html>` element. A thin JS content script syncs user settings from `browser.storage.local` onto these attributes, and a `MutationObserver` handles dynamically loaded content (infinite scroll, SPA navigation).

The clickbait filter scores titles against a database of ~1000 sensational phrases across categories (shock bait, curiosity gaps, fake urgency, etc.) combined with structural analysis (ALL CAPS ratio, punctuation spam, emoji density) and per-channel reputation tracking.

No data leaves your browser. No analytics. The only network request Unplug makes is the clickbait filter fetching thumbnails from YouTube's own image server (`i.ytimg.com`), without cookies, to check their colors locally.

### Permissions

- **storage** — keeps your settings in your browser
- **activeTab** — when you click the toolbar button, lets the popup see which site the current tab is on
- **Access to YouTube, Reddit, X and LinkedIn** — to run on those four sites, and nowhere else

Unplug doesn't ask for your browsing history or for access to every site.

## Development

There's no build step: the folder is the extension. Load it unpacked (see Installation) and reload it after a change.

Tests use Node's built-in runner (Node 20 or newer), no install needed:

```
node --test tests/
```

They check that the manifest, the settings registry and the site scripts agree (every toggle is wired to something, every site's hosts match its content script), the clickbait scorer against titles it used to get wrong, and backup and restore.

## License

MIT

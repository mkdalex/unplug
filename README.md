# Unplug

Built with Claude :)

A browser extension (Chrome, Edge, Firefox) that removes distracting and addictive elements from YouTube, Reddit, X, and LinkedIn. Take back control of your attention.

## Why Unplug?

Unplug isn't a site blocker. You're not trying to quit YouTube or Reddit — you just don't need the algorithm constantly feeding your subconscious with recommended videos, trending topics, shorts, and engagement bait every time you open a page.

Every thumbnail, every "Up next" sidebar, every trending carousel is designed to hijack your attention and pull you deeper. Unplug strips all of that away so you can use these sites on your own terms — search for what you came for, watch it, and leave.

Pair it with an ad blocker like [uBlock Origin](https://addons.mozilla.org/en-US/firefox/addon/ublock-origin/) and you get a clean, quiet browsing experience with zero noise.

## What It Does

Click Unplug on one of these sites and you get a plan of the page you're on, with every part that can go where it really is. What's red wants your time, what's blue wants a reaction, what's yellow wants your money. Click a part and it's gone from the page. Click its outline to bring it back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/popup-dark.png">
  <img src="docs/popup-light.png" width="400" alt="Unplug's popup on a YouTube video. It's a plan of the page, in which Up next, Shorts, ads and autoplay are only outlines, because they're hidden.">
</picture>

In a hurry? Pick a level instead: **Gentle** hides ads, upsells and the pushiest extras, **Balanced** (the default) also hides recommendations, trending and suggestions, and **Strict** makes each site as quiet as it gets.

## Features

### YouTube

| Feature | What It Does |
|---------|-------------|
| **Homepage Feed** | Swaps the home page's recommendations for a search box and shortcuts to your subscriptions, Watch later, history and playlists |
| **Sponsored** | Hides the ad cards mixed into the home page, search results and "Up next", and the panel an ad opens beside the video. Ads inside the video player are left to your ad blocker |
| **Search Clutter** | Removes the "People also watched", "For you" and "People also search for" shelves from search results. Shelves that answer your search, like "From health sources", "Top news" or a channel's latest videos, stay |
| **Calm Titles** | Turns SHOUTED TITLES!!! back into normal ones and drops the emoji, right in your browser. Names and acronyms keep their capitals, and hovering over a title shows the original |
| **Real Frames** | Shows a frame from the middle of each video instead of the thumbnail made to get your click. Live streams have no frames yet, so they keep their thumbnail |
| **Shorts** | Removes the Shorts shelves (search results included), the sidebar link, channels' Shorts tabs, the Shorts filter in search, and individual Shorts in feeds. Opening a Short, from a link or from inside YouTube, goes to the normal video player instead, and a channel's page of Shorts opens its videos |
| **Sidebar Recommendations** | Hides the "Up next" video list on the watch page, and gives the video its room. A playlist, live chat or transcript still opens there |
| **Topic Chip Bar** | Removes the filter bar at the top of the feed (Gaming, Music, etc.) |
| **Grayscale Thumbnails** | Strips color from thumbnails to reduce visual pull ("No color" in the popup) |
| **Clickbait Filter** | Scores video titles using heuristic analysis (ALL CAPS, emoji spam, sensational phrases) and dims videos that exceed the threshold, including in the "Up next" column. Adjustable sensitivity (low / medium / high). For a title that's borderline, a loud thumbnail can settle it, but a harmless title is never dimmed for its picture. Acronyms like NASA or BBC NEWS don't count as shouting. |
| **Comments** | Hides the entire comment section |
| **Subscribe / Like / Dislike / Share** | Hides individual action buttons under the video |
| **Notification Bell** | Removes the bell icon from the top bar |
| **Create Button** | Hides the upload/create button |
| **End Screen Cards & Video Wall** | Removes overlay cards and the end-of-video recommendation grid |
| **Autoplay** | Turns autoplay off on every video and hides the switch |
| **AI Summary** | Hides YouTube's AI-generated video summaries |
| **Merch & Donations** | Removes merch shelves, donation prompts and offers, the product cards laid over the video, and the Products list that opens by itself beside it |
| **Fact-check Panels** | Off by default. Hides the notes from Wikipedia and others that YouTube puts by videos on disputed topics. Help for people in a crisis is never hidden |
| **Live Chat** | Hides the live chat panel on streams |
| **Channel Info** | Options to hide channel profile pic, name, and subscriber count |
| **Explore Links** | Removes the sidebar's links to browse: Music, Movies, Gaming, News, Podcasts, Charts and Playables |

### Reddit

| Feature | What It Does |
|---------|-------------|
| **Always Open on Following** | Opens the home page on Following, the communities you joined, instead of the For You feed that Reddit picks. Go to For You yourself and it leaves you there until you next come back to the home page |
| **Home Feed** | Swaps the feed on the home page for a search box that also takes you straight to a community (type `r/` and its name). Subreddits, Popular and search are left alone |
| **Promoted Posts** | Removes sponsored/promoted posts and ads |
| **Trending Today** | Hides the trending news carousel. What a community's moderators pinned to the top stays |
| **Recommended Communities** | Removes "Communities you might like" suggestions |
| **Right Sidebar** | Hides the entire sidebar |
| **Popular and News** | Removes both links from the left sidebar |
| **Explore, Games and Communities** | Removes the Explore link, Games, and the lists of recent and joined communities from the left sidebar |
| **Chat** | Hides the chat button and panel |
| **Notifications** | Removes the notification icon |
| **Create Post** | Hides the create post button |
| **Comments** | Hides comment sections on posts |
| **Nested Replies** | Keeps the top-level comments and hides the replies under them |
| **Comment Actions** | Hides the row of buttons under each comment (vote, reply, share) |
| **Voting** | Removes upvote/downvote buttons and counts, on posts and comments |
| **Awards** | Hides award buttons |
| **Share Button** | Removes the share button on posts and comments |
| **Related Posts** | Hides "More posts like this" sections, and the suggested videos laid over a video that has ended |
| **Join Buttons** | Removes join/leave community buttons |
| **Login / Signup Nags** | Hides signup prompts, "Get the app" banners, Google's sign-in box and the wall that covers the page if you aren't logged in, and lets the page scroll again. Reddit's question whether you're old enough for a community stays |
| **Grayscale Images** | Strips color from post images |

### X / Twitter

| Feature | What It Does |
|---------|-------------|
| **Always Open on Following** | Switches you to the Following tab whenever X puts you on "For You" — the actual fix, since hiding the tab alone doesn't stop X putting you back there. If you show the For You tab and go there yourself, it leaves you there until you next come back to the home page. X sorts Following by what's popular as well: for the newest posts first, press the tab again and pick Recent |
| **For You Tab** | Hides the algorithmic tab on the home timeline (cosmetic — it doesn't switch feeds on its own). Profile, Explore and Notifications tabs are untouched |
| **Promoted Posts** | Removes ads from between the posts, in any language. An ad you've opened stays |
| **Trending / Today's News** | Removes the trending and news sidebar modules |
| **Who to Follow** | Removes follow suggestions |
| **Premium / Verified Upsells** | Hides subscription and verification nags |
| **Engagement Counts** | Hides like / repost / reply / view numbers, leaving the buttons usable |
| **Replies** | Hides the replies under the post you opened. If that post is itself a reply, the thread above it stays |
| **Left Sidebar** | Hides any of it, or all in one drag down the plan: Home, Explore, Notifications, Chat, Grok, History, Creator Studio, Premium, Communities, Bookmarks, Profile, More, and the Post button |
| **Notification Badge** | Hides the unread count pip without hiding the Notifications item itself |
| **Grayscale Images** | Strips color from post images |

### LinkedIn

| Feature | What It Does |
|---------|-------------|
| **Always Sort Feed by Recent** | Switches the feed off LinkedIn's algorithmic "Top" ranking and onto Recent every time you open it — LinkedIn quietly puts you back otherwise. Pick Top yourself and it leaves you there until you next open the feed. Some accounts no longer have the sort menu: there, Settings > General preferences > Preferred feed view in LinkedIn does it for good |
| **Posts Resurfaced by Reactions** | Hides posts that only reached you because someone in your network liked or commented on them ("Jane Doe likes this"). Genuine reposts are left alone. |
| **Promoted Posts** | Removes sponsored posts from the feed |
| **Suggested Posts** | Removes algorithmically injected "suggested" content |
| **Whole Home Feed** | Swaps the feed for a search box and links to My Network, Jobs, Messaging and Notifications. The box to start a post in stays |
| **"Start a Post" Box** | Hides the composer at the top of the feed |
| **LinkedIn News** | Removes the "Today's top news" module from the right rail |
| **Add to Your Feed** | Removes follow and page suggestions |
| **Premium Upsells** | Hides Premium nags in the sidebar |
| **Try Premium Button** | Hides the Premium button in the nav bar |
| **Sidebar Ads** | Removes the right-rail ad units |
| **Games** | Hides the Queens / Pinpoint / Tango puzzle shelf |
| **Profile Card** | Hides your profile summary in the feed's left rail |
| **Profile View Stats** | Hides how many people looked at your profile and your posts |
| **Nav Bar** | Hides any of it, or all in one drag across the plan: Home, My Network, Jobs, Messaging, Notifications, Me, For Business |
| **Notification Badges** | Hides the red unread counts, and Home's red dot, without hiding the nav items |
| **Reaction & Comment Counts** | Hides the numbers, leaving the buttons usable |
| **Like / Comment / Repost Bar** | Hides the action bar under posts |
| **Comments** | Hides comment sections |
| **Messaging Bubble** | Removes the chat in the bottom-right corner, and the conversations that pop up there by themselves. One you open yourself, with "Message" on somebody's profile, still comes up |

Jobs and Messaging are left alone by default — only the algorithmic and
dopamine layer is switched on out of the box.

### General

- **A plan of the page** — in the popup, every part you can hide is a button in the place where that part is. A pale one isn't on this page right now, a dashed outline is one you've hidden. Drag across several to do the same to all of them. The three big buttons take everything that wants your time, your reactions or your money off the page at once, and pressed again give back just what they took
- **See what a button does** — point at one and the page outlines what it hides, in the same color, and brings back what's hidden for as long as you point. The popup says how many of it there are
- **Hide something else** — point at anything on the page to hide it, for anything the buttons don't cover, or when you can't find the button. Unplug says in words what you've chosen and outlines everything that would go, before it saves anything. If it has a switch for what you're pointing at, like an ad or a Short, it uses that: the switch knows the other places the site puts it, and keeps working when the site changes. Take a bigger or smaller part with the arrow keys, or everything like it, then press Enter. Undo is right there, and everything you've picked is listed in the popup, where you can rename it, switch it off for a while or remove it
- **Levels** — Gentle, Balanced or Strict, for one site in the popup or for all of them on the settings page. A mix you've put together yourself is kept under "Yours" while you try the others. When an update brings a new switch, it follows the level you picked
- **Pause** — shows everything on a site for 5 minutes, 15 minutes, an hour, or until you resume. It ends by itself, your settings don't change, and the toolbar icon is gray in the meantime
- **Peek** — where a feed is hidden, one click brings back just that feed for 5 minutes
- **Any site, from anywhere** — the popup opens on the page you're on. The site's name at the top takes you to the levels and to the other three sites
- **Backup & restore** — "All settings and backup" in the popup opens the settings page, where you can download your settings and picked elements as a file and restore them on another browser. It can also reset everything. Restoring and resetting can both be undone
- **Says when something's wrong** — the popup tells you when a page needs a reload before Unplug can run on it, and when two copies of Unplug are running in the same tab and overwriting each other. If your browser only lets it run on a site when you press its button, as Firefox does with a site that came with an update, one click sorts that out. It also says so when it can't find something that such a page always has: then the site has probably changed, and one click opens a filled-in report for you to send, or not
- **Instant apply** — changes take effect immediately without refreshing the page

## Installation

Unplug is Manifest V3 and runs on Chrome and Edge 121+, and Firefox 140+.

### Firefox
[Get Unplug from Firefox Add-ons](https://addons.mozilla.org/firefox/addon/unplug/).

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

If you also have Unplug from a store, switch that copy off first. Two copies overwrite each other, so toggles appear to do nothing. A copy loaded from a folder says "Test copy" in its popup, and keeps its own settings.

## Early Development

This is an early version. The extension works well on YouTube, Reddit, X, and LinkedIn but there's more to come.

### Planned
- **More sites** — Instagram, TikTok web, and other attention-hungry platforms
- Additional toggles for existing sites as they update their UI

### Known Limitations
- These sites change their pages often, and a switch may stop working until Unplug catches up. X changes the most: it's replacing its web app with a rebuilt one, country by country, and Unplug handles both. It also knows the video page YouTube is trying out on some people, with comments and recommendations behind buttons beside the video
- YouTube is tested on the real site. Reddit, X and LinkedIn need an account or turn automated browsers away, so they're tested on stand-in pages written from what's known about the real ones. If the popup says "Not found" about something you can see on the page, please press "Report it"
- Some toggles find things by their English text (LinkedIn's sort menu, most of its sidebar headings, and what it says above promoted, suggested and resurfaced posts; Reddit's trending and recommendation boxes; some of X's sidebar; YouTube's Create button and some search shelves), so on a site set to another language they may do nothing. The Following tabs on X and Reddit are then found by their position
- Things you point at are found again by the names the site gives them. Some of those names are in the site's language, and a part with no name is found by its position, so either can come back one day. The picker warns you about the second kind
- Reddit and YouTube seal off the inside of some parts of their pages. What's in there can only go with the whole part, or with a switch if Unplug has one for it; the picker says which
- Old Reddit (old.reddit.com) is a different design and isn't supported; the popup says so
- Firefox forgets a copy loaded from a folder when it closes. The one from Firefox Add-ons stays
- Desktop only — not designed for mobile browsers

## How It Works

The extension uses CSS attribute selectors driven by `data-unplug-*` attributes on the `<html>` element. A thin JS content script syncs user settings from `browser.storage.local` onto these attributes, and a `MutationObserver` handles dynamically loaded content (infinite scroll, SPA navigation). Pauses and peeks sit on top of the settings instead of rewriting them: the attributes carry what applies right now, and a timer in the page ends them. Nothing is redirected or pressed until your stored settings have been read. A small background script opens the welcome page after installing and turns the toolbar icon gray in paused tabs.

The stylesheets are the only place that says what a switch hides. The popup reads those same files to count and outline things on the page, so what it tells you can't drift from what's really hidden.

The clickbait filter scores titles against a database of ~1000 sensational phrases across categories (shock bait, curiosity gaps, fake urgency, etc.) combined with structural analysis (ALL CAPS ratio, punctuation spam, emoji density). Calm Titles rewrites titles with a handful of rules (which words are shouting, which are names) — no server, no AI, no crowd-sourced database.

No data leaves your browser. No analytics. Unplug asks the network for two things, both off by default and both pictures from YouTube's own image server (`i.ytimg.com`). The clickbait filter fetches the thumbnails of borderline titles, without cookies, to check their colors locally: it looks for alert reds, yellow lettering and neon, never at faces. Real Frames has the page load a frame of a video where it would have loaded the thumbnail. YouTube already keeps those frames for every video, so there's nothing to work out and nobody else to ask.

### Permissions

- **storage** — keeps your settings in your browser
- **activeTab** — when you click the toolbar button, lets the popup see which site the current tab is on
- **Access to YouTube, Reddit, X and LinkedIn** — to run on those four sites, and nowhere else

Unplug doesn't ask for your browsing history or for access to every site.

## Development

There's no build step: the folder is the extension. Load it unpacked (see Installation) and reload it after a change.

With Node 22 or newer, and nothing to install:

```
npm test               # quick checks in Node
npm run test:browser   # the real extension in Chrome or Edge, offline
npm run test:firefox   # the same in Firefox
npm run package        # unplug.zip for the stores, from the last commit
npm run pictures       # the pictures in docs/, for this page and the stores
```

The quick checks make sure that the manifest, the settings registry and the site scripts agree (every toggle is wired to something, every site's hosts match its content script), and cover the clickbait scorer and Calm Titles against real titles, levels, pauses, backup and restore, and how the picker names things.

The browser tests load the extension into a real browser, press its toolbar button and use its mouse and keyboard, on stand-in pages served at the sites' own addresses. They turn every switch on by itself: it has to hide what the page marks as its own (`data-hidden-by="hideShorts"`) and nothing else, so a new switch needs an example in `tests/browser/pages/`. YouTube's stand-in follows the real site's markup. The other three are written from what's known about it, so check those sites by hand when you change something there. X has two, one for each version of its site, and YouTube one more for the video page it's trying out. Run them in both kinds of browser: a page looks a little different to an extension's scripts in Firefox, so things can work in one and not in the other. Set `BROWSER_PATH` to use a particular browser.

Where things live:

- `lib/settings.js` — every site and toggle, the levels, pauses and peeks. Adding a toggle starts here
- `lib/plan.js` — the plans of the pages, drawn in text. A new toggle needs a place on one: a letter, as big as the part should be. What a page always has is listed here too, which is how the popup notices that a site has changed
- `lib/site-runtime.js` — what every site script shares: settings, attributes, page scans
- `content/` — one script and one stylesheet per site
- `lib/picker.js` — pointing at something to hide it. `lib/target.js` works out what you mean and how to find it again, and `lib/picked.js` keeps it hidden
- `lib/show-me.js` — counts and outlines what a switch hides, while the popup is open. `lib/selectors.js` reads that from the stylesheets
- `lib/clickbait.js`, `lib/calm-titles.js`, `lib/real-frames.js`, `lib/calm-card.js` — the clickbait filter, Calm Titles, Real Frames, and the card that stands in for a hidden feed
- `popup/`, `options/` — the toolbar popup and the settings page, with their shared parts in `lib/ui.js` and `lib/ui.css`
- `fonts/` — Archivo, cut down to the letters used, under the SIL Open Font License
- `icons/` — `icon.svg` is the source for every size except 16px, which has its own drawing (`icon-16.svg`) so it stays sharp

## License

[MIT](LICENSE)

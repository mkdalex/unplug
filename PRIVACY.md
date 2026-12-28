# Privacy Policy

Unplug collects no data, runs no analytics, and makes no network requests to any server we control. There is no server — Unplug has no backend of any kind.

## What Unplug stores

Your settings (which toggles are on, the level you last picked, a mix of your own you've set aside, when a pause ends, and any elements you've picked to hide) are saved with the browser's built-in `storage.local` API.

To open Shorts in the normal player, Unplug also leaves itself two notes in the part of the browser's storage that belongs to YouTube: which Short it is just leaving, and when YouTube last refused to play one there. YouTube's own pages can read those two.

To hide things, Unplug marks the page you're on with which of that site's switches are on. The site could read those marks, and tell from them that you use Unplug.

All of this stays on your device, inside your own browser profile. Unplug never sends it anywhere, and we have no access to it. A backup file is only created when you download one, and only goes where you put it.

## Network requests

Unplug only ever asks for pictures, only from YouTube's own image servers (`i.ytimg.com` and its numbered mirrors, such as `i9.ytimg.com`), and only while you have one of these two switched on. Both are off unless you turn them on or pick the Strict level.

- **Clickbait filter:** fetches the thumbnail of a video whose title is borderline, to look at its colors. The request carries no cookies, and the picture is looked at entirely on your device.
- **Real Frames:** has YouTube's page load a frame of a video in the place where it would have loaded that video's thumbnail.

Nothing about the pictures, or about you, is sent anywhere else.

If the popup can't find something that a page always has, it offers to report it. Pressing that button opens a form on GitHub, with the names of those parts, Unplug's version and the page's language filled in. Nothing is posted unless you submit the form.

## Permissions

- `storage`, to keep your settings.
- `activeTab`, so that when you click Unplug's toolbar button the popup can see which site the current tab is on.
- Access to YouTube, Reddit, X and LinkedIn, to run on those sites. Unplug does not run on, or read, any other site, and does not request your browsing history.

## Third parties

Unplug does not use any third-party analytics, advertising, or tracking services. No data about you or your browsing is collected, sold, or shared with anyone.

## Source code

Unplug is open source. You can read the complete, unmodified source at [github.com/mkdalex/unplug](https://github.com/mkdalex/unplug).

## Contact

Questions about this policy can be raised via a GitHub issue on the repository above.

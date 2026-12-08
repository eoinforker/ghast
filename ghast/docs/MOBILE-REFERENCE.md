# Mobile reference: Figma and Bluesky on a phone

From the owner's two screen recordings (December 2026, Android, 1200x2670): the Figma app from launch to sign-in to a file, and the Bluesky app's home, drawer, explore, feeds, chat, notifications, profile and settings. Personal details in the recordings are left out on purpose. Patterns only; Ghast's versions are its own. The frames are cut by `site/scripts/reference-frames.sh` outside the repo (in this cloud session: scratchpad `ref-2a6756d1-…/key` for Figma, `ref-b22449c5-…/key` for Bluesky).

## What each does well, and Ghast's version

### Launch and first screen
- **Figma:** a one-colour splash with the mark alone, then a welcome screen: one large illustration made of the brand's own shapes, one plain line of what the app is for ("…on the go"), a filled primary button and a plain text secondary. Nothing else.
- **Bluesky:** a full-bleed brand-colour splash with the mark, then straight into content with skeleton rows (grey shapes in the layout of posts) while loading.
- **Ghast:** splash is the ghost on the page colour; first screen is one real capture-with-a-why (from the example project) as the picture, one line ("Keep why you designed it that way."), "Sign in" filled, "Look around first" as text. Loading uses skeletons shaped like blocks, never a spinner on a blank page.

### Sign-in
- **Figma** hands off to a browser tab and an account chooser, then shows a plain "Returning to the app" screen with a small spinner, so the person always knows where they are. Weak spots worth avoiding: a pop-up permission detour before sign-in, and a cookie banner covering half the form.
- **Ghast:** sign in in place where possible; if a browser is needed, say "Returning to Ghast…" on the way back. No cookie banner (Ghast has no trackers).

### Home
- **Figma:** "Recents" as a large left-aligned title, the account avatar at top right (opens settings), a plain list: thumbnail of the real file at its real shape, name, one grey line of context. Bottom bar of four: Recents, Search, Activity, Mirror; the active one sits in a pale pill behind its icon, with a label under every icon.
- **Bluesky:** the mark centred in the top bar, a menu at left, a shortcut at right, swipeable tabs of feeds under it with an underline on the current one; a floating compose button bottom right; five icon-only tabs at the bottom with the avatar as the last one.
- **Ghast:** large title ("Library" or the project's name) left, avatar right; list or grid of projects with their real covers; bottom bar of four with labels: Library, Search, Inbox, You, plus a floating capture button (the island on a phone is "add": camera, photo, file, link, note, voice). The active tab in a pale pill.

### Navigation drawer (Bluesky)
- Slides from the left over a dimmed page: avatar, name, handle, small counts; then a list of big, plain rows with an icon each (the current one bold); a thin rule; small links (terms, privacy); two small pill buttons at the foot (feedback, help).
- **Ghast:** a drawer for less-used places: Projects, Rooms, People, Decisions, Memory, Teams, Settings; foot: Colophon, Privacy, "Send feedback". No follower counts.

### A file or project page
- **Figma:** a floating top bar of round buttons (back, a pill with the file name and its page, comments, more) over a full-bleed grey canvas; a one-time "What's new" card with a picture and a single "Got it"; coach marks ("Tap and hold to comment") that point at the thing.
- **Ghast:** a project page on a phone gets the same floating round back and more buttons over its cover; a one-time tip appears once, pointing at the add button, then never again.

### Menus and sheets
- **Figma:** the "more" menu is a small card anchored to its button with a quiet title ("Share file"), icon-and-label rows, and a rule before the less common actions. Comments open as a bottom sheet with a handle, an empty state that says what to do ("Tap and hold anywhere…").
- **Bluesky:** an explanatory banner sits inline at the top of a list with an icon, two lines and a close X.
- **Ghast:** anchored menus with a small title and a rule before rarer actions; bottom sheets with a handle for anything longer; empty states always say the next action in one line.

### Explore and search
- **Bluesky:** a search field at the top, then "Your interests" as pill chips with one clear button ("Edit interests"), then a numbered "Trending" list: bold title, two grey lines, small avatars and a count.
- **Ghast:** search at the top; under it, chips of the person's own themes; then "Recently explained": the latest captures with their whys. No trending, no counts of other people.

### Feeds and lists
- **Bluesky:** "My feeds" as rows (icon, name, chevron) with a "Discover new feeds" section under a large heading, a search field and "Pin" buttons.
- **Ghast:** Projects and Rooms as rows (cover, name, chevron) with "Start a project" under them.

### Notifications and chat
- **Bluesky:** notifications filtered by pill chips at the top (All, People I follow, Replies, Follows); each row an icon, avatar, bold actor, one line of what happened, grey preview, time.
- **Ghast:** "Inbox" for captures waiting for a why, and room activity, with pill filters (All, Needs a why, Rooms); gentle, never a red badge count.

### Profile
- **Bluesky:** a banner, a large avatar overlapping it, Edit and share buttons on the right, name, handle, counts, a short bio, then tabs (Posts, Replies, Media…), a pinned item first.
- **Ghast:** cover, avatar overlapping, name and handle, a one-line bio, tabs (Work, Rooms, Process); no follower counts on the page.

### Settings
- **Figma:** an X to close, the account row at the top (avatar, name, email, chevron), teams with a tick on the current one, then General rows with chevrons, "Log out" plain at the end. Sub-pages are one row each (for example a single "Enhanced contrast" switch).
- **Bluesky:** a banner when something needs attention, the avatar and name centred, then rows with an icon each (Account, Privacy and security, Moderation, Notifications, Content and media…).
- **Ghast:** account row at the top; Teams with a tick; then rows with icons: Capture, Agents, Privacy, Sync, Appearance, About; "Sign out" plain at the end. A sub-page can be a single switch.

## Rules these add for Ghast on a phone
1. A labelled bottom bar of four, the active tab in a pale pill; one floating add button.
2. Large left-aligned page titles; the avatar top right opens You and settings.
3. Real thumbnails at their real shape in every list.
4. Skeletons while loading, shaped like what is coming.
5. Anchored menus with a quiet title; bottom sheets with a handle for longer things.
6. One-time tips, pointed at the thing, shown once.
7. Inline banners with an icon, two lines and a close X for anything that needs attention.
8. Every empty state names the next action in one line.

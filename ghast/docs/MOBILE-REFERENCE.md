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

## Are.na on a phone (the owner's recordings, 8 Dec 2026)
Two recordings of Are.na's web app on Android, dark theme: a channel, its search, the feed, the command palette and settings. Personal details in them are left out on purpose. Frames: scratchpad `ref-beddd56f-…/key` and `ref-a1cf4855-…/key` in the cloud session; cut again with `site/scripts/reference-frames.sh`.

What it does, and Ghast's version:
- **A channel opens as its words first.** A large breadcrumb title (where / who / channel name), then one quiet row of small actions (search, Follow, Connect →, …), then the facts as label-and-value rows (Started, Modified, Length), "This channel appears in", then the view controls, then the blocks. **Ghast:** a project on a phone opens with its name large, one row of small actions (search, Share, …), one line of facts, then the work. Keep it to one screen before the first capture.
- **View controls as two tiny radio pairs** (Grid / Table, 1-column / 2-column). Switching to one column shows each picture large, edge to edge, with its small caption under it. **Ghast:** a one-column / two-column switch on phones (one column is the "look closely" mode); keep it two small choices, not a menu.
- **The grid is the content, nothing else:** two columns of pictures at their own shapes, a tiny grey caption under each, no cards, no borders, no hover. **Ghast:** the same on phones (matches pick 3).
- **A paywalled view says so in place:** a blue banner, "This feature requires Premium to access". **Ghast:** we have no paywall for individuals; never gate a view. If something isn't built, say so in one plain line in place.
- **Bottom bar of five unlabelled icons** (home mark, search, add, a notification count, the avatar initial). Compact, but the icons alone are hard to read. **Ghast:** keep the labelled bar decided in MOBILE-REFERENCE (four labelled places and a floating add); no unread count by default.
- **Search inside a channel is a sheet** over the page: the channel's name, a text field already focused, "Recent channels" below, and dark skeleton rows while results load. **Ghast:** search on a phone opens as a sheet with the field focused, the current project as its scope, recent projects under it, and skeleton rows while loading.
- **The command palette works on a phone too:** "Search Are.na or jump to…", then COMMANDS (New channel, New group, Keyboard shortcuts, Advanced search, Switch theme) and PAGES (My profile, Feed, Explore, Editorial, Help, Settings…), each with a small icon. **Ghast:** the palette on phones too, from the search tab: actions first (New project, Capture, Note, Link, Switch theme), then places.
- **Loading is skeletons everywhere:** dark grey shapes where the title, facts and tiles will be, never a spinner on its own. **Ghast:** the same (GAPS-APP fix 9).
- **The empty feed is one large, calm statement** ("Your feed is empty. Discover how other people use Are.na…") above one featured example as a big card. **Ghast:** an empty library or inbox is one calm sentence and one real example to open (the example project), not a list of tips.
- **Settings is one long page** of small grey section labels and plain controls: name fields, profile description, avatar, notification emails as a three-way choice, other emails as checkboxes, default landing page, theme, and accessibility options including **Reduce motion**, **Display a privacy indicator on channels**, and **Hide the notification counter**; then email, password, sessions (log out everywhere), perks, plan and delete account with a plain note about how long it takes. An index at the top jumps to each part. **Ghast:** Settings on a phone as one page with an index; include Reduce motion (following the system by default), a privacy indicator on public rooms, and "hide counts" on by default; sessions with "sign out everywhere"; delete with a plain note.

What not to take: the unlabelled bar, the Premium banner, the dense label-value facts block taking a whole screen before the work, and the faint rules under every section label (the owner dislikes visible lines; use space instead).

## Pinterest on a phone (the owner's recording, 8 Dec 2026)
One recording of the Pinterest Android app: home feed, a pin, a board, search with filters, account and profile. Personal details left out. Frames: scratchpad `ref-pinterest/key`.

What it does well, and Ghast's version:
- **A floating three-item bottom bar** (Home, Search, Saved) as one rounded pill over the content, labelled, no add button in it. Calm, and the content runs underneath. **Ghast:** our labelled bar can float the same way, a rounded pill over the work, with the add button as its own floating circle.
- **Masonry of pictures at their own shapes**, rounded corners, a small caption and a "…" under each, nothing else: no cards, no borders. **Ghast:** the moodboard view on phones; the grid stays even.
- **A pin opens as the picture full-bleed,** then one row of actions (like, comments, share, …) and one big filled Save, the maker's name, then "More to explore" as the same masonry. **Ghast:** a block opens as the picture full width, then its why in the person's words, one row (Share, …) and one primary action ("Frame for sharing" or "Copy for agent"), then "Related" as the same grid. No like or comment counts.
- **Back is a round button floating on the picture;** "Remixed from…" credits the source in a pill on the picture. **Ghast:** a round back button on the picture; "Built on <room> by <person>" as a quiet pill when a block came from someone else's room (the communal credit we promised).
- **A board page:** big title, count, one line of description, the maker, then the masonry. **Ghast:** a project or room on a phone, the same order.
- **Search refines with chips of related words,** each with a tiny picture ("Easy", "Heart", "Simple"), then "What inspires you?" with picture-led suggestions; a filter button opens a bottom sheet with radio choices (All, Videos, Boards, Profiles) and Reset / Apply. **Ghast:** search chips from the person's own themes and kinds (with a tiny capture each), a filter sheet (kind, project, has a why, date) with Reset / Apply. No trending, no "inspires you" from other people.
- **Skeletons in the shape of the masonry** while loading. **Ghast:** the same.
- **Empty states are one line and one button** ("Inspire with a Pin", Create; "You haven't saved any ideas yet", Find ideas). **Ghast:** one line and one button on every empty view.
- **Profile:** avatar, name, a short bio prompt, Edit profile, tabs (Created, Saved); a share sheet shows the profile as a card with a big avatar, then share targets (Copy link first). **Ghast:** profile tabs Work / Rooms / Process; sharing a room or standards page shows it as a card first, then Copy link and the phone's share targets.
- **Account settings is a plain list** of rows with chevrons under "Your account". **Ghast:** the same plain list on phones, with the index from the Are.na notes.

What not to take: follower counts, like and comment counts, "Refine your recommendations", the red Save, the algorithmic home feed, and anything that turns saving into a social score.

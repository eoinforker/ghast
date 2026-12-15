# Changelog

What changed in Ghast, version by version. The newest is at the top.

Each release is cut from this file: the section under a version's heading
becomes that release's notes, and a release cannot be made for a version
that has no section here. Write for the person using Ghast, not for the
people building it. See `docs/RELEASING.md`.

## 0.8.0

### Anywhere

- A link can be kept without opening Ghast first: `ghast://save?url=…&why=…` is read by the
  extension, a Shortcut or any app, and lands in the Inbox asking for its why. Only a web
  address is accepted, so a link cannot choose a scheme.
- A collection has a **Slides** view: the work one capture at a time, at its own shape, the why
  under it in the person's serif, arrows to move. `/app/p/<collection>/slides`.
- A published collection can carry **notes**: one line of critique from a signed-in person,
  shown under the work with their handle, and a plain form to add one, no scripts.

### The look

- The brand guard is green again. Frosted panels, press-shrinks, soft card shadows and literal
  corners are gone; the system is one 8/14 radius pair, one shadow for what floats, and colour
  that darkens under a press. A view still crossfades in place.
- One line, everywhere: *Keep why you designed it that way.* The site title, social card,
  description, README and extension name now say the same thing.

### Also

- The standalone garden's header no longer links back to Explore.
- `docs/COMPETITIVE.md`: what the shipped Are.na, Cosmos and Pinterest apps can do that Ghast
  cannot yet, with the ten moves and where each sits in the code.
- `docs/COMPARISON.md`: the same screens side by side, at desk and phone size.

## 0.7.0

The first Ghast. The app that began as Margin, a Mac app, has been rebuilt
to run on Mac, Windows and Linux, and renamed for the ghost that now lives
in it. An archive made with Margin opens as it is.

### Everywhere

- Sign in, and a private copy of the archive is kept in the account, so it
  is there on every computer signed in to it. Only the account can read
  it. The sign-in sheet says so before anything is sent, and Settings can
  turn it off.
- The me menu says how it stands in a few words: *Up to date*, *Sending 3*,
  *Offline, will catch up*. Offline, everything works and catches up later.
- A project can be kept on this computer only, from its own sheet. Then
  nothing of it is sent, and what was in the account is removed.
- A room or a project can be private, shared by a link nobody could guess,
  or public. The link opens one read-only page.
- Ghast in a browser, at the service's `/app`: the same archive, signed in
  to the same account, on any computer or phone. Add a note, a link or a
  file, write a why, make a room public, and keep working offline. What
  needs a computer (capturing the screen, recording, cropping, exporting a
  film, a repository) is said in a sentence instead of offered.

### Arranged around blocks

- A project is a channel: what is known about it in ruled columns, then
  every capture as a block in an even grid.
- No sidebar. Views are pills top left, search top right, a dock bottom
  left and one round button to add.
- Open a block to see the thing itself beside its facts, its connections
  and what is related.
- One view menu (grid, moodboard or list) and a right-click menu on every
  block.

### Under the hand

- Select blocks with a band, Shift or Ctrl/⌘, and carry them to a project
  or a room. Delete, move and connect happen at once and can be undone.
- Arrow keys walk a grid, Space is a quick look, and a picture zooms and
  pans on its page.
- Ctrl/⌘K opens a palette that goes to any project, room, block or view
  and runs any action.
- Ask a question and the answer is your own blocks, each with the reason it
  was found. Without a key of your own it is worked out on the computer and
  nothing is sent.
- Frame a picture for sharing: a quiet backdrop, padding, corners, a
  shape, and your own why as a caption if you want it. Export, copy, keep
  it beside the original or use it as the project's cover.
- Cut a recording with an in and an out handle on its filmstrip (the
  arrows nudge them), and export the cut as MP4, WebM or GIF. The film
  itself is never changed. Its poster can be framed like any picture.
- Crop a picture on its page. The original is kept beside the crop, so
  the crop can be changed or taken off again.
- Say a why instead of typing it: hold Alt (⌥ on a Mac) on the island's
  card and speak. It is kept as your voice, with a waveform. With a Gemini
  key it is also written out, apart from your why; otherwise it stays a
  voice.
- Changes on the themes map can be undone and redone like everything else
  (Ctrl/⌘Z, Ctrl/⌘ Shift Z), Delete works there, and a question steers the
  map: what answers is lit and can be gathered as a group.
- A first run you do rather than read: name a project, capture something,
  write one why, choose how quiet Ghast should be.
- Settings is a page of ruled rows, kept as they are changed.
- A block's menu can move it to another project or connect it to a room.
- The search field finds what the palette finds: letters in order, best
  match first.
- The two example projects are marked as examples, are never counted as
  your work, and go with one button in the library (Undo brings them back).
- On Linux, quiet mode and reminders work on X11 when `xprop` or `xdotool`
  is installed. On Wayland they can't, and Ghast says so instead of
  offering them.
- On Windows, an area captured in a browser keeps the page's address, read
  from the browser's address bar. This is new and has not yet been tried
  on a Windows machine.
- Your AI key and Figma token are kept sealed by the system's keychain.

### The house

- Rooms: collections that cut across projects, for guidelines, references
  and standing context. A block can sit in many.
- The library: every project, every room, and the throughlines that keep
  coming back.
- The themes map is back: one surface to pan and zoom, groups as framed
  piles, threads between groups that share meaning. A group can carry a
  note, and quietly offers captures that might fit it.
- A room says what it is for (guidelines, standing context, references or
  a collection), and shows exactly the words an agent is given.

### People

- A service for sharing: sign in, and a room can be made public at its own
  address. Nothing else is seen by anyone.
- Follow people, and keep one of their blocks in a room of your own, marked
  with where it came from.
- Open someone's block as a page of its own, and report a public room that
  shouldn't be there.
- Look after an account from Settings: change the password, sign out
  everywhere, or delete it. Where the service sends email, confirm your
  address and reset a forgotten password.
- A `ghast://` link opens a public room or a person straight in the app:
  `ghast://room/<handle>/<room>` and `ghast://person/<handle>`.

### Your process, verified

- Every picture and why that reaches your account is written, as it
  arrives, in a signed record only your account can read: a fingerprint
  and a time, never the picture or the words.
- A public project can show its process: turn on *Show the process* in its
  sheet. Its page then has the trail from the first capture to what
  shipped, the directions tried with why each was chosen or let go, and a
  *Verified by Ghast* mark on every picture and why. It is off until you
  turn it on, and never shows a block marked never share.
- A mark says exactly what it proves: Ghast saw this exact picture and why
  in your account by that time. It does not say who made them. Anyone can
  check one at `/verify`, or with a small open script, without trusting
  Ghast's word.
- Your page, on the web and in People, gains **Work**: the projects you
  show with their process. Empty until you choose.
- Carry a process anywhere: its link unfurls as a card with its own
  picture, and there is a badge and a card to embed in a portfolio.

### A place to come back to

- Your page: a ghost that is yours (drawn from your handle, and growing a
  little as your archive does), your name, a line in your own words, where
  you are from, and the plain facts. It is in the Ghast menu, with or
  without an account, and on the web at your handle if you have one.
- Keepsakes: your first why, first room, first turning point, first project
  told, first connection between two projects, first year. Each appears
  when it happens, with its date and the block it came from. They are
  yours alone unless you choose to show them.
- Seasons, in the Library: a letter for each month and year that has ended,
  made of your own whys and pictures. It can be framed and exported.
- A year ago today, at the head of the look-back, when there is something
  from that day. It can be put away.
- Weeks tended: how many weeks you kept anything in. It never goes down.
- When someone connects one of your public blocks into a room of theirs,
  People tells you once, in their words if they wrote any.
- There are no streaks, no scores and no counts of followers.

### Decisions, and why

- **A why is a commit.** A capture kept with its why is said to be *kept
  with a reason*: on the island, in your words, for a moment, and on the
  block's page, with when and where. Select several blocks and *Keep with
  one why* to keep them together under one reason.
- **Directions.** Try a direction (“dark onboarding”, “three tiers”) from
  the line over a project's blocks, and what you keep goes on it. Choose
  one (*we chose this one, because…*) or let it go (*a dead end,
  because…*): either only with a reason, which becomes a decision with the
  work it stands on. A direction let go is a dead end in your design
  memory, so an agent is warned off it.
- **The decision log** is a project's new *Decisions* page: every decision,
  direction chosen and dead end, in order, with your reason and the
  pictures behind it. Copy it, save it as Markdown or a page, frame it in
  the export studio, or tell it through Tell's new *Decision log* cut.
- **Evolution as a diff of reasons.** Under two versions, every why kept
  between them, in order. Or compare two directions side by side, or
  wiped, with the reasons on each.
- A git branch named `direction/<name>` is a direction, and merging it
  chooses it, with the merge's own message as the reason if you wrote one.
  A Figma version named `[dark onboarding] Welcome` goes on that direction.
- Directions and decisions travel with the private copy and are in Ghast
  in a browser too.

### Teams, in free preview

Ghast is free, forever, for every individual. Teams are the only thing it
will charge for, and while they are in preview nothing is charged and no
card is asked for: there is no checkout anywhere.

- **Make a team, or join one,** from the new Teams button in the dock. An
  owner, admins, members and guests; invitations by a link that works
  once, or sent to one email address and good only for it.
- **Nothing of yours is in a team until you share it.** Share a project
  from its sheet, a room from its page, or a direction from Decisions,
  each asked first in words that say exactly what the team will see. The
  team reads it from your private copy as it stands, it stays yours, and
  it leaves with you. Blocks marked never share stay out.
- **A team's page** has its space (what was shared, with its pictures,
  directions and decision log), its design memory merged from what was
  shared with whose words each claim came from, its people, its agents,
  the record of every read, and its settings. Team spaces are in the
  library too.
- **The team's memory for agents,** with a team token an admin makes:
  scoped to the team and to projects, revocable, and every read written
  down, with whose blocks it cited. The same memory API and MCP tools.
- **Admins** remove people, change roles, hand the team on, choose how
  long the record is kept, and can require single sign-on with OpenID
  Connect. SAML isn't built, and says so.
- A guest sees only what they were invited to. Someone removed loses
  access at once.

### For agents

- The MCP server gains `list_rooms` and `get_room`, so an agent can read
  your guidelines before it builds.
- **Design memory.** Ghast works out what it has learned of your taste from
  your own archive: principles (rules you tagged or put in a guidelines
  room, patterns in your whys like *too loud* or *groups, not folders*, the
  words your reasons keep coming back to), decisions and what else was
  considered, dead ends and why they were dropped, colours from the
  pictures you kept, type you named, and references. No model writes it,
  and every line names the blocks it stands on, with your words.
- The **Memory page** (the me menu, or *Design memory* in the palette)
  shows it per project or for everything. Pin what is right, strike out
  what is not, say a principle in your own words or write one of your own.
  Mark a block *Never share*, from the page or a block's menu, and it is
  never given to an agent or put on a shared page.
- Agents read it only when you let them. On this computer, Ghast's agent
  server answers six new tools (`get_design_memory`, `get_principles`,
  `get_decisions`, `get_rejected`, `why_was`, `check_against_memory`) once
  *Agents on this computer* is switched on. The same switch governs every
  other tool of the agent server too: until it is on, an agent reads
  nothing and files nothing, and turning it off stops it at once. From anywhere, a cloud agent
  reads the copy in your account with a memory token: the projects you
  choose, read-only, until it expires or you revoke it. *Connect an agent*
  gives the config for Claude Code, Cursor or any MCP client, and shows
  exactly what the agent will be given.
- Everything an agent read, and when, is listed on the Memory page.
- Two more tools, on this computer and with a memory token:
  `list_directions` (what was tried, chosen and let go, with your reasons)
  and `get_decision_log` (a project's decision log, with its evidence).

### Installing and staying current

- Installers for Mac (Apple silicon and Intel), Windows and Linux (AppImage
  and .deb).
- Ghast keeps itself current. It looks for a newer version now and then,
  fetches it in the background, and puts one row in its menu when it is
  ready. It never restarts without being asked; an update left alone goes
  in the next time Ghast is quit. Settings has a switch to stop it looking.
  A copy that cannot replace itself (an unsigned build, or the .deb) only
  says a newer one is out and where to get it.

### Not carried over from Margin yet

Margin's finer film editing (cutting out the middle, speed ramps, zooming
on clicks), the Figma plugin bridge, coding-session hooks and the phone
inbox.

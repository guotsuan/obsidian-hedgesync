# Hedgesync

Sync Obsidian notes with HedgeDoc documents using frontmatter links and [`hedgesync`](https://github.com/tionis/hedgesync).

[Install from the Obsidian plugin store](https://community.obsidian.md/plugins/hedgesync)

Hedgesync maps each Obsidian note to one HedgeDoc document through a configurable frontmatter property. You can push and pull by hand, push automatically on save, or edit together in real time with live sync.

## Highlights

- Live sync: edit a note in Obsidian while others edit it in HedgeDoc. Changes go both ways as they happen, without moving your cursor or polluting your undo history. Several notes can be live at once.
- Live sync survives connection loss: edits made while offline are merged with remote edits when the connection returns.
- See where others' cursors are, with their names, and they see yours (in HedgeDoc or in Obsidian).
- A status bar item shows the live sync state of the active note and who else is in it.
- Log in from Obsidian with any login method your HedgeDoc server offers (OIDC, GitHub, LDAP, email, ...).
- Push the active note to HedgeDoc, or pull the HedgeDoc document into it.
- Create a HedgeDoc document from a note, or a note from a HedgeDoc document.
- Copy or open the published page (`/s/...`) and slide link of a note.
- Change who can view and edit a note (for notes you own).
- Pull all linked notes across the vault, keeping local frontmatter.
- Browse the notes you have opened on a server, see which are already in your vault, and import the rest; find linked vault notes missing from your server history.
- Optional auto-push when linked notes change.

## Requirements

- Obsidian desktop **1.13 or newer**. Mobile is not supported. Hedgesync 0.3.0 is the last version for older Obsidian releases.
- A HedgeDoc **1.10.4 or newer** server. HedgeDoc 1.10.3 and older use Socket.IO 2, which hedgesync cannot talk to; HedgeDoc 2 is not supported yet.

## Install

### Community plugin store

Install Hedgesync from the Obsidian plugin store:

https://community.obsidian.md/plugins/hedgesync

### Manual install

Download `main.js`, `manifest.json` and `styles.css` from a release and place them in:

```text
<Vault>/.obsidian/plugins/hedgesync/
```

Then reload Obsidian and enable **Hedgesync** in **Settings → Community plugins**.

## Getting started

1. In **Settings → Hedgesync**, set the **Default hedgedoc server URL**.
2. Open **Accounts** and select **Add account** and log in through your server's login page. You can skip this for public notes. Instead of logging in, you can paste a session cookie (`connect.sid`) from a browser where you are logged in.
3. Open a note and run **Create hedgedoc document from active note**, or add a link to an existing document in the frontmatter (see below).
4. Run **Toggle live sync for active note**, or select the status bar item, to edit together in real time.

## Frontmatter

Default frontmatter key: `hedgedoc` (configurable).

```yaml
---
hedgedoc: https://md.example.com/my-note-id
---
```

Any link to the note works, including its published page (`/s/...`), its slide view (`/p/...`) and action links such as `/my-note-id/publish`.

A bare note ID uses the default server:

```yaml
---
hedgedoc: my-note-id
---
```

Object form:

```yaml
---
hedgedoc:
  noteId: my-note-id
  serverUrl: https://md.example.com
---
```

Push and create send the note body and use the Obsidian `title` property (or the filename without `.md`) for the HedgeDoc title. Local `tags` can be a list or a comma-separated string. An empty `tags` property clears the remote tags. If the property is absent, existing remote tags are kept. Other HedgeDoc settings, such as `type: slide`, stay in the remote YAML.

Pull updates the body and keeps the local properties. Import copies the HedgeDoc title and tags into the new note's properties. The overwrite prompt compares the bodies, so metadata-only changes do not trigger it.

In display math delimited by lines containing only `$$`, the plugin adjusts spaces after leading `+` and `-` signs for HedgeDoc. Obsidian uses ordinary spaces when it receives those formulas.

## Commands

- `Sync active note to hedgedoc` (push)
- `Sync active note from hedgedoc` (pull)
- `Toggle live sync for active note`
- `Open linked hedgedoc document`
- `Copy published link of active note`
- `Copy slide link of active note`
- `Open published page of active note`
- `Change who can view and edit the linked hedgedoc note`
- `Create hedgedoc document from active note`
- `Create note from hedgedoc document`
- `Pull all linked notes from hedgedoc`
- `Browse hedgedoc notes`
- `Log in to hedgedoc`

Assign keyboard shortcuts in **Settings → Hotkeys**.

## Live sync

While live sync is on, the open editor and the HedgeDoc document share the same body. Your edits are sent as you type, and remote edits are applied to the editor directly. If the note is not open in an editor, remote edits are written to the file. To send the title and tags during live sync, run **Sync active note to hedgedoc**.

- **Starting**: if the note and the HedgeDoc document differ, you choose which version to keep (with **Warn before overwrite** off, the HedgeDoc version wins).
- **Connection loss**: the status bar shows **Offline**. Keep editing; when the connection returns, your edits and the remote edits are merged.
- **Cursors**: other people's cursors appear as colored carets; their name shows briefly when they move and when you hover the line. Your cursor is shown to them while your editor has focus, except inside the front matter, which only you see. HedgeDoc shares cursors but not selections.
- **Read-only notes**: if you are not allowed to edit the note, remote changes still arrive, but local changes are not sent.
- **Start automatically**: with this setting on, live sync starts when you open a linked note and stops when you close its last tab.

## Links

With **Translate links** on, the plugin translates links between the vault and HedgeDoc using the same core as [Vulcan](https://github.com/tionis/vulcan)'s HedgeDoc routes:

- A link to a vault note linked to a note on the same server (`[[Notes]]`, `[[Notes#Next steps|label]]` or a relative Markdown link) reaches HedgeDoc as a link to that note, with HedgeDoc's anchor for a heading.
- A link to a heading of the note itself becomes a link to HedgeDoc's anchor.
- A link HedgeDoc cannot follow (to a note without a HedgeDoc note on that server, to another file, or one that does not resolve) shows there as its text.
- Links to linked notes added in HedgeDoc come back as vault links, in the vault's link format; text nobody changed in HedgeDoc comes back exactly as written.

This applies to push, pull, creating and importing notes, and live sync. For each note the plugin keeps the texts both sides last agreed on in its `data.json`. Images are not uploaded or downloaded yet: an embedded file shows in HedgeDoc as its name. In live sync, other people's cursors can be a few characters off on lines with translated links.

## Browse notes on a server

**Browse hedgedoc notes** lists the notes in your HedgeDoc history on a server: the notes you have opened there while logged in (HedgeDoc has no list of all notes you can access). It needs an account for that server.

- Each note shows when you last opened it, its tags, and the vault notes linked to it, or **Not in the vault**.
- Search by title, tag or vault path, and turn on **Only notes not in the vault** to see what is missing.
- **Import** creates a linked note in **Folder for new notes**, named after the note's title; **Import N** imports every listed note that is not in the vault. **Open** opens the linked vault note.
- **Pin** or **Unpin** a note in your HedgeDoc history (pinned notes are listed first, here and in HedgeDoc).
- Below the list, **linked vault notes not in your history** shows vault notes linked to this server that the history does not list. **Add to history** opens the note on the server as you, which makes HedgeDoc add it to your history; **Add N to history** does this for all of them. If a note still does not appear, it was deleted, you have no access, or its link uses a different form of the ID (see below).
- A vault note counts as linked when its frontmatter link uses the same note ID as the history: the ID in the note's address in HedgeDoc (its alias, or the long generated ID). A link written with a different form of the ID, such as the raw UUID, is not recognized.

## Accounts

You can have one account per HedgeDoc server, as many servers as you like. **Settings → Hedgesync → Accounts** lists them with the account name and when the session was last checked:

- **Add account**: enter a server URL, then **Log in** on the server's login page (any method it offers: OIDC, GitHub, LDAP, email, ...) or paste a session cookie from your browser. A pasted cookie is checked with the server before it is saved.
- **Check** (refresh icon): asks the server whether the session is still valid; expired sessions are marked.
- **Log in again**, and **Log out** (login-window sessions are ended on the server) or **Forget** (a pasted browser cookie is only removed, so your browser stays logged in).
- The command **Log in to hedgedoc** opens **Add account** for the active note's server.

- **Background checks**: shortly after Obsidian starts and every 6 hours, each account's session is checked. This also keeps it alive: HedgeDoc extends a session whenever it is used (by default to 14 days). When a session has expired you get a notice, and errors caused by missing access say whether to add an account or log in again. An expired login cannot be renewed without you, since the server's login page needs you to sign in.

The login window uses its own temporary browser session; after you sign in, only the HedgeDoc session cookie is kept and the window's data is discarded.

Session cookies are kept in Obsidian's secret storage, not in the plugin's `data.json`, and cookies saved by older versions are moved there automatically. Cookies are only ever sent to their own server.

## Troubleshooting

- **"The TLS certificate ... is not trusted"**: the server uses a certificate from a private certificate authority. Install that CA in your operating system's certificate store; hedgesync uses the system store when Obsidian's Node.js version supports it (Node 22.15 or newer). On older versions, start Obsidian with `NODE_EXTRA_CA_CERTS=/path/to/ca.pem`.
- **"... runs HedgeDoc 1.10.3 or older"**: upgrade the server to HedgeDoc 1.10.4 or newer.
- **"The server did not accept the session"**: the session expired or the cookie is wrong. Check the account in **Accounts** and log in again.
- Error details are logged to the developer console (**View → Toggle developer tools**) with the prefix `[hedgesync]`.

## Settings

- **Default hedgedoc server URL**: for new documents and links that store only a note ID.
- **Accounts**: logins per server (see above).
- **Frontmatter link property**: frontmatter key of the link (default `hedgedoc`).
- **Warn before overwrite**: ask before a manual push or pull replaces different content.
- **Auto push on save** and **Auto push delay**.
- **Request timeout**.
- **Live sync → Start automatically**.
- **Links → Translate links** (see above).

## Privacy

- External service: the HedgeDoc servers you configure or link to.
- Data sent: the note body, the title and tags on push or creation, note IDs or URLs, and the session cookie for that server.
- Network requests happen only for sync features (commands, live sync, auto-push, login) and for checking saved accounts every few hours.
- Local storage: settings in `.obsidian/plugins/hedgesync/data.json`; session cookies in Obsidian's secret storage.
- Telemetry, ads, paid features, remote code: none.

## Development

```bash
npm install
npm run dev     # watch build
npm run build   # production build
npm run lint    # Obsidian plugin rules
npm test        # unit tests, and the HedgeDoc adapter against hedgesync's test server (needs ../hedgesync and Bun)
```

The HedgeDoc protocol, operational transformation and HTTP API come from
hedgesync's Rust core, compiled to WebAssembly and committed in
`vendor/hedgesync-wasm` (its `REVISION` file names the hedgesync commit);
`src/hedgedoc/` adapts it to the plugin and owns the websocket and HTTP
transport. The build embeds the WebAssembly in `main.js`. To update it from a
hedgesync checkout (needs Rust with the `wasm32-unknown-unknown` target and
`wasm-bindgen-cli`):

```bash
HEDGESYNC=../hedgesync scripts/vendor-wasm.sh
```

Manual test install path: `<Vault>/.obsidian/plugins/hedgesync/`.

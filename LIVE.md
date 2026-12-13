# Studio connection

[Pairing instructions](GUIDE.md#edit-a-server) · [CommandPrompter](https://github.com/CyR1en/CommandPrompter)

Pairing exchanges preset libraries only. The [configuration editor](GUIDE.md#edit-configuration) stores `config.yml` and `prompt-config.yml` locally. Neither file is part of a connection, draft or publish request.

To preview custom items in a paired draft, [open a resource pack ZIP](GUIDE.md#preview-a-resource-pack) in the browser. The plugin sends no pack URL or assets. The ZIP stays in the tab, and only the preset fields such as `item_model` and `custom_model_data` travel with the library.

## What to trust

Use a browser and Studio host you trust. The host serves the JavaScript that handles the plaintext file. A compromised host, browser extension, plugin with console authority or server administrator could change presets. A prompt alone can change how a privileged command validates input. Approve only your own tab.

The relay can see IP addresses, timing, message sizes, ephemeral public keys and opaque room identifiers. It can drop or delay connections. It has no file store, database, account credentials, command interface or session keys. The browser stores no server file or key in local storage. The plugin console and hosting panels may retain invitations and console input in their logs. Invitations alone cannot authorize a connection.

## Pairing protocol v1

1. On `cmdp studio` the plugin creates an ephemeral P-256 key pair. Its invitation is the first 24 bytes of SHA-256 of its public key, encoded as unpadded base64url. The browser takes it from the URL fragment and clears that fragment. No invitation is sent in an HTTP request or query string.
2. The plugin opens `/live/v1/plugin`, sends the 32-byte SHA-256 digest of the raw invitation bytes and waits for a one-byte acknowledgement of value 1. The browser waits until the user checks the Terms of Service box and chooses **Continue**. It then opens `/live/v1/browser` and sends that room digest followed by its own fresh public key. Both use binary WebSocket messages. The first join consumes the room. A second tab cannot join or replace the first.
3. The relay passes the browser key to the plugin. The plugin replies with its own public key. Both keys use 91-byte DER SubjectPublicKeyInfo encoding. The browser checks the server fingerprint against the invitation before using the channel.
4. Both sides derive the P-256 ECDH shared secret and use [HKDF-SHA256](https://www.rfc-editor.org/rfc/rfc5869.html) to derive separate 32-byte AES keys. The salt is SHA-256 of the plugin public key followed by the browser public key. The UTF-8 info label identifies the sender, either `cmdp-studio/v1/plugin` or `cmdp-studio/v1/browser`.
5. Each direction uses [AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) with a 128-bit tag and its own 96-bit big-endian counter starting at zero. These counters are implicit in the ordered connection. An authentication failure closes the session. Reconnection always requires new keys and console approval.
6. The browser sends an encrypted `hello`. The plugin responds with a random eight-digit verification code in the encrypted channel. The owner uses that code at the server console. A mismatch consumes the invitation. No server file is sent before approval.

## Editing

The browser can request `read`, `touch`, `cancel` or `save` with a revision and UTF-8 file. The plugin replies with JSON metadata, optionally followed by a newline and the original document bytes. The revision is the lowercase SHA-256 hex digest of those bytes. The browser verifies the digest when opening a snapshot and when confirming a save. There is no general command or path argument.

The plugin checks for outside edits every five seconds. A publish checks the expected revision, validates the document with the plugin parser, compares all three action collections and stages changes in memory. Any action change requires a fresh console approval tied to that exact document. The console and browser show a matching revision prefix. The one-time approval code is separate. Approval expires in two minutes. Cancellation, a stale file, a mismatched code or lost authorization prevents the pending change from being committed.

The registry serializes in-game edits and Studio commits. The plugin backs up the previous file, checks the bytes again, rechecks authorization, atomically renames a temporary file over `presets.json` and publishes the validated registry generation. Avoid running an independent tool that continuously replaces the file. An external writer does not share the plugin's lock.

## Deployment boundaries

Use TLS for public traffic. Nginx proxies the two upgrade paths to a relay on the private Docker network. Browser upgrades require a configured origin. Plugin upgrades omit the browser Origin header. Origin checking is a browser safeguard. Key verification and console approval establish authority. The relay disables message compression and limits socket counts, registration time, message rates, sizes and outgoing buffering. The plugin enforces a separate 1 MiB file limit and server-side session deadlines. See the [OWASP WebSocket security guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) and [session expiration guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

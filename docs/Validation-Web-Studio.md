# Official site and Web Studio

## Reproduction

The independent listening room on the custom domain served the new instrument gallery. A visit to the studio directory returned HTTP 404. The separate GitHub Pages build already supported WebAssembly but predated this gallery and the native download service.

## Integration

The main website job builds the runtime and the two offline packages alongside existing material. The landing page keeps its Mac preview specifications and directs visitors to Web Studio in their chosen language. A two-bar duet offers an editable copy with confirmation and undo. Visitors with session storage disabled can still download their duet.

Only the studio path enables WebAssembly. The main Worker redirects the bare studio path, preserves the language, serves the application shell and assigns the manifest and WebAssembly media types. Browser downloads are attachments. Versioned Mac downloads continue to use the distribution binding.

## Verification

Tested against the website delivery branch e914ae5 and browser runtime from 5e9ac38. Chrome 159 on macOS 27.3 passed 28 layout and project-help cases, the full listening room suite, the two-language duet handoff, seven workstation widths and all 18 score tests. The local browser restarted with no server, played the stored project, restored versions and exported a byte-identical mix. The portable file opened offline with a clean profile. WebAssembly rendered 64 bars at 40 BPM into 74,016,044 bytes of stereo PCM16 while live playback continued.

Worker tests use the built-in assets and the revision manifest separately. They verify the redirect, CSP, MIME types, attachment delivery, missing paths and preservation of versioned download routes. Reproduce the cases with the commands in website/README.md. Retain the local report for the tested revision. Check both language routes from the public hostname after publishing.

The browser edition records keyboard notes. It does not replace native microphone and hardware routing. Browser storage belongs to the site and profile. Export Web JSON to move music from GitHub Pages. Physical mobile devices and live audio in Safari still require verification. A local WebKit harness with a suspended audio clock could render an offline listening copy.

## Staged rollout

The earlier public Worker serves the gallery without the Studio directory route. The launcher checks the script policy of the Studio entry page before choosing the same-origin editor or GitHub Pages. A local two-origin test covers English and Chinese, opening a two-bar duet and undo on both Workers. Only the exercise data is handed off. The URL fragment is cleared before entering the editor.

The first production bootstrap returned HTTP 403 when reading the public manifest using the default Python client. The publisher now identifies itself with the project name and repository. The bootstrap endpoint returned its expected uninitialized state in a read-only retry. The publisher test guards the client identity and keeps authorization off unsigned requests.

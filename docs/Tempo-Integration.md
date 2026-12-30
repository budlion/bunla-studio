# Tempo integration and Mac distribution

Baseline `b6caf8c` on Apple silicon. The PR head and merge revision identify the candidate for the required checks. Related work is tracked in #77, #79 and #80.

- Exercise the project click separately from free training. Set, Sessions and Studio reuse the host clock. Test subdivision, accent, rests and gain while retaining the count-in. Leaving training stops playback. Training must never change the project tempo.
- Local checks covered native Studio, WebKit, iOS compilation, browser controls in both languages, layouts down to 320 px, offline asset verification and isolated companion launches. The reduced offline artwork keeps the archive within the site publisher's file limit. Physical iPad interaction, actual microphone recording and two-device recording control need separate device testing.
- Studio, Audio and Play retain their published executables and update archives. The six new companion builds have separate identities and bundles. Public DMG links require verified stable assets. Drafts must remain hidden. The Tempo desktop launch needs confirmation in a user session before public distribution. No Studio native rebuild is being shipped here.

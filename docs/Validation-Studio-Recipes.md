# Studio guided audio routing · #54

Baseline `22f5ec326c9a639cc59b2646dea6bd5d1626bf74` · code candidate `cd985456eda5717fc70c369fe978f10c03910fa5` · Apple silicon, macOS 27.4, Swift 6.4.2, macOS 14 target.

## Boundary

Open **Record → Audio → Audio routing → Guided setup** in Studio. Each activity starts with unassigned sources. The preview reads the proposed buses and sends. **Replace patch** rechecks endpoints, player conflicts and the prior patch before recording one routing edit. **Start** still owns capture permissions and the audio lease. Publishing requires its own confirmation. The Studio home screen, standalone controls, saved formats, capture clock and mobile and web permissions are unchanged.

Practice records the instrument alone. A separate headphone bus receives a channel or stereo app reference. Instrument monitoring in software is optional. Apply send effects to the monitor cable to keep the instrument dry. An active recording send with effects identifies its destination before Start. In teaching, each participant selects a different source. Two armed buses share the recorder clock.

After Stop, **Review takes** lists names, durations and the project cursor. Restore app outputs before insertion. Cancel keeps the set available. **Add to project** requires the reviewed take IDs and the recording's original project selection to match. It uses the existing checked project transition. Undo and Redo affect the inserted tracks together. They leave exported files and recorder state alone.

## Verification

All 189 offline routing checks passed, including 24 checks marked `R54`. The focused runner uses `Tests/support.sh` with an isolated test home and the `LoopRoutingCheck3.run` entry point. The first regression build exposed the missing recipe API. An experimental Swift batch build failed to link. The standard debug compiler settings were restored for the rerun.

| Case | Status | Evidence |
| --- | --- | --- |
| R54-1 · Practice | PASS | Empty draft, stereo reference isolated from Record, optional extra instrument send, dry and printed send indicators. |
| R54-2 · Teaching | PASS | Duplicate assignment blocked. Distinct channels on one interface and identical channel numbers on separate devices go to separate recording buses. |
| R54-3 · Refusal | PASS | Temporary workspace lock rejects a second owner. Missing input, missing app, offline headphones, same-device feedback and duplicate Mixer monitoring refuse the patch. |
| R54-4 · Patch history | PASS | Preview alone leaves history intact. Replacement, undo and redo leave capture off. A stale preview or pending set blocks replacement. |
| R54-5 · Project history | PASS | Read-only review, changed cursor, changed set, routed player, oversized take and repeated insertion. Successful import preserves aligned starts and exact WAV bytes across save, reload, undo and redo. Existing exports survive. |
| R54-6 · Bilingual UI | TYPE-CHECKED | `Tests/EditorCheck.swift` has English and Chinese render cases for unassigned, practice and teaching sheets at 536 × 455 and review at 480 × 390. Inspect `EditorRecipe*.png` from the integrated editor suite. |

## Open checks and risks

- Native walkthrough and VoiceOver remain untested here. In both languages use the keyboard to choose sources, read both destinations, cancel with Escape, reopen and apply with Return. Verify Start remains separate and cancelling review preserves the set.
- No physical capture, OS permission prompt or playback was requested. With authorized test equipment, verify exclusive ownership across apps, denial at Start, disconnection, headphone isolation, the common recorded start and restoration. Use isolated input channels. Device labels cannot prove what the hardware mixes.
- Software monitoring has an approximately 80 ms alignment buffer. Prefer direct hardware monitoring for the instrument. An independently captured app continues on its original output. Check that output for speakers and doubling before Start. Use one monitoring path.

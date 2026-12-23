# Compile once per verification run

[Discussion and results](https://github.com/budlion/bunla-studio/issues/47) · [Standalone checks](Verification.md#before-merging)

The previous local gate for 3c76a8f took 1,105 seconds on the Apple silicon builder. The private PR job took 25 minutes 18 seconds, including 20 minutes 23 seconds for native validation and packaging. These are separate measurements. Queue time and Apple review are outside both.

| Work per full gate | Previous | Current |
| --- | ---: | ---: |
| Studio Release builds, Mac and Simulator combined | 4 | 2 |
| Debug app compiles for Ideas, Editor, Recovery, Studio and themes | 5 | 1 |
| Optimized Stage host | 1 | 1 |
| Required theme and layout frames | 70 | 70 |

The first two rows count full app compiles. Small fixture programs and independent optimized audio workloads are outside those rows. The gate builds in a fresh directory, tests the extracted native archive and keeps per-suite processes, preferences, fixture files and live sockets. No reusable executable enters from another job. The original individual commands still work for local diagnosis.

## Evidence

On the same Mac, 40102db passed all ten stages in 1,066 seconds while the previous main gate was also compiling. The difference from 1,105 seconds under lighter load is not a controlled comparison. The 1,879 distinct PASS labels and their 2,154 expected occurrences matched the baseline after removing the repeated Studio run. The filenames of all 70 theme images and 83 diagnostic images matched. DSP correctness passed. After that run, the collector was tightened to reject incomplete PNGs, extra files and symbolic links. The final timings and revision are attached to the linked issue.

The regression fixture exercises the real orchestration without Xcode. It passed eight cases covering the normal path, damaged archive, missing and truncated snapshots, an extra ZIP, and errors from packaging, editor and Studio. It checks for early failure, no promoted package directory, and one invocation of each build driver. Run `bash Tests/merge-gate-fixture.sh` after changing the gate.

The private Mac runner verifies the current merge revision and the final main commit. Keep the PR in draft during iteration. On a shared builder avoid overlapping a manual benchmark and CI. The compiler and audio timing tests compete for CPU. Use the private job for routine full evidence, inspect its exact revision and keep signing and publication separate. An infrastructure or source change invalidates earlier results.

The merge gate report measures native compilation, packaging and visual tests in the verification row. The last two rows cover collection and validation of the resulting files. On failure, check the first failing stage and reproduce that suite alone. No CI bypass, version substitution or cross-run cache is needed to roll back. Revert the gate changes together to restore independent compiles.

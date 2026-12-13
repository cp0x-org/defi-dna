# Reading a single data release

A page used to load its index from a moving branch and could later open a
record from a newer collection. Pin a release once for a tab and once for
each pipeline pull. A normal retry must use that same release. Starting a
new page load is the explicit action for switching to the latest publication.

The manifest holds a format version, a release ID and a map from logical
filenames to SHA-256 digests. The ID is the SHA-256 of the JSON encoding of
the sorted filename/digest pairs. Store each exact UTF-8 payload under
`objects/<digest>.json`. Write objects before replacing the manifest. Publish
the manifest, all new objects and the existing human-readable files together.
Keep earlier objects available for tabs that opened before publication.

The data client and pipeline share manifest validation, file selection and
integrity checks. On an older GitHub data repository with no manifest, pin
one immutable commit before reading any payload. Check for a manifest
again at that exact commit. Only a second 404 enables the legacy reader.
An old publication can omit status. A missing file named in a manifest
is always an error. The pipeline, browser and local preview use the same
SHA-256 implementation, including on HTTP origins without SubtleCrypto.

The footer follows release selection even on a direct detail-page retry.
Generated protocol filenames mirror the current publication. Old objects
remain under their immutable names for already pinned readers.

A missing object or wrong hash is a failure of the selected release. Never retry against the moving
branch. Missing metrics stay unavailable. No feed text, dates or risk
interpretations are changed by packaging.

Exercise publication changes in the middle of a read, a missing object,
tampering, concurrent opens, an explicit reset and the previous GitHub
format. Verify the bundle against the actual published protocol set.

## Collector consistency

Collection, publication and pull validate the stored feed cells, metrics,
change history and source timestamps before replacing generated files. A
collector reading an older index without a status file starts with that
index's source timestamps. A partial refresh keeps the untouched entries.
A case-only rename uses the previous record only when its ID matches the
original directory entry. Check the manifest for colliding names before
selecting files. Map known record IDs, metrics, index rows and change
history to the same local spelling. Preserve retired IDs in the history and
keep original bytes on pull for each file that needs no normalization.
Collector timestamps must parse. A provider's own update label stays verbatim.

Stage all writes before installing them. Keep the previous files until
installation succeeds. An installation error restores those files so a retry
still sees the original values and logs the change once. Unrelated retired
protocol names are removed only after installing the new manifest. Content
objects remain available for previous releases. Once the replacement has
committed, a failed backup or staging cleanup emits a warning for the
leftover artifact and does not undo the committed result. Attempt every
remaining cleanup even when one fails.

Rollback handles a reported filesystem error in the running process. The
file set is not a database transaction across a power loss or independent
concurrent writers. Use a single writer for the generated directory. Readers
requiring a coherent release use the manifest and immutable objects.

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
one immutable commit before reading any payload. A missing object or wrong
hash is a failure of the selected release. Never retry against the moving
branch. Missing metrics stay unavailable. No feed text, dates or risk
interpretations are changed by packaging.

Exercise publication changes in the middle of a read, a missing object,
tampering, concurrent opens, an explicit reset and the previous GitHub
format. Verify the bundle against the actual published protocol set.

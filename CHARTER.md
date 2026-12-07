# Project charter

The constraints the project is built under. Code, data and interface follow from
them. Changing section 1 requires written agreement from the Ethereum Foundation
and an amendment committed here.

## 1. No composite scoring

The project publishes no risk score, rating, index or ranking of its own.

None of the following may ever ship:

- a number, letter or grade computed from more than one feed's value;
- an average, median or weighted sum across feeds presented as a property of a
  protocol;
- a "reconciled" column that picks which feed is right;
- a default sort order that reads as a risk ranking;
- our own commentary in place of a feed's words.

What is allowed, because it is not the same thing:

- **Measured quantities** — TVL, incident counts. Facts published by their
  source, not verdicts about risk.
- **Facts about our own coverage** — whether a feed publishes anything about a
  protocol, when we last read it. These describe this project, not the protocol.

Stated once: _arithmetic across feeds is forbidden; carrying one feed's own
published value is not._

## 2. Verbatim, with a link and a date

Every value is stored as the feed published it, as a string, with the URL we
read and the date the feed gave. The stored record behind each card is public
as plain JSON in the data repository, with every change in its history (section
4), so nothing is hidden behind our choice of what to display. The interface
renders that record; it never reprints it raw.

## 3. Gaps are data, and the dashboard says no more than it knows

The dashboard shows one thing per cell: whether that feed publishes data about
that protocol. It shows no value there, because feeds assess different objects —
one grades a protocol, another the vaults inside it — and putting their values in
one table would invite a comparison none of them supports.

A feed that covers nothing and a pipeline failure are stored as different states
(`none` and `error`). A failed refresh keeps the previous value rather than
emptying a cell.

## 4. Open by construction

AGPL-3.0, public repository. Data is plain JSON in the repository, so every
change to every cell is in the git history — including changes a feed later makes
to its own page. Corrections arrive as pull requests.

## 5. Neutrality

The maintainers hold no undisclosed commercial relationship with any listed
protocol or feed provider. The architecture is the structural guarantee:
computing no score of our own leaves nothing to tilt.

### Which feeds are in the registry

A feed enters the registry, and stays in it, while all of these hold:

1. Its methodology is public: what it assesses and how, in words a reader can
   check.
2. Its assessments are published at stable links, so every value shown here can
   be checked at its source; where the feed dates an assessment, that date is
   shown with it.
3. It names the object it assesses — a protocol, one of its deployments or the
   vaults inside it — and the site shows that object beside its readings.
4. It does not assess a protocol it owns or runs, directly or through a related
   entity.
5. It publishes its own assessment of risk: a rating, a grade, a score, a stage,
   or a judgement on each part it reviews. A source that publishes only measured
   quantities (section 1), such as counts of events, is shown as a measurement
   outside the feed columns, not as a feed.
6. It is proposed by pull request, and the decision to include it, or not, is
   recorded in that pull request with the reason.

A feed that stops meeting them, or stops publishing, is switched off — its
column is removed and its stored values are kept — and, if that lasts, removed
from the registry. The pull request that does either records why.

## 6. Amending this charter

Sections 2 to 5 may be strengthened by ordinary pull request. Section 1 may not
be relaxed without written agreement from the Ethereum Foundation, recorded here
with the date and the text of that agreement.

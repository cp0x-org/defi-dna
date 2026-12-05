import { ExternalLink } from './UI.tsx'

const LINK = /(https?:\/\/[^\s)]+)/

/** A note with its URLs clickable, for a metric that names where to look (a Snapshot space). */
export const Linked = ({ text }: { text: string }) => (
  <>
    {text.split(LINK).map((part, k) =>
      LINK.test(part) ? (
        <ExternalLink key={k} href={part}>
          {part.replace(/^https?:\/\//, '')}
        </ExternalLink>
      ) : (
        part
      ),
    )}
  </>
)

/** An open pull request, as far as the limit cares. */
export interface OpenPull {
  number: number;
  author: string;
  /** GitHub's `author_association`: OWNER, MEMBER, COLLABORATOR, CONTRIBUTOR, NONE… */
  association: string;
  isBot: boolean;
  createdAt: string;
}

/** A contributor may have this many pull requests open at once: each one costs a person a review. */
export const OPEN_PULL_LIMIT = 3;

/** Whoever can merge is not held to the limit. */
export const TRUSTED_ASSOCIATIONS: readonly string[] = ["OWNER", "MEMBER", "COLLABORATOR"];

export interface LimitOptions {
  limit?: number;
  trusted?: readonly string[];
}

/**
 * The pull requests to close: for every author beyond the limit, the newest ones. The oldest stay
 * open, so the limit cannot be used to push out work that is already under review.
 */
export function pullsOverLimit(pulls: readonly OpenPull[], options: LimitOptions = {}): OpenPull[] {
  const limit = options.limit ?? OPEN_PULL_LIMIT;
  const trusted = options.trusted ?? TRUSTED_ASSOCIATIONS;
  const byAuthor = new Map<string, OpenPull[]>();
  for (const pull of pulls) {
    if (pull.isBot || trusted.includes(pull.association)) continue;
    byAuthor.set(pull.author, [...(byAuthor.get(pull.author) ?? []), pull]);
  }
  const over: OpenPull[] = [];
  for (const own of byAuthor.values()) {
    const oldestFirst = own.toSorted(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number,
    );
    over.push(...oldestFirst.slice(limit));
  }
  return over.toSorted((a, b) => a.number - b.number);
}

/** What the author reads on the closed pull request. */
export function closingComment(limit: number = OPEN_PULL_LIMIT): string {
  return [
    `Thank you for the proposal. This pull request was closed automatically: you already have ${String(limit)} open pull requests here, and the timeline keeps at most ${String(limit)} per contributor so that each one gets a real review.`,
    "",
    "Nothing is lost. Reopen it once one of the others is merged or closed.",
  ].join("\n");
}

/** MeepleUp-aligned interest scale for table voting. */
export const VOTE = {
  REALLY_WANT: 3,
  INTERESTED: 2,
  MAYBE: 1,
  NO_VOTE: 0,
  RATHER_NOT: -1,
};

export const VOTE_OPTIONS = [
  { value: VOTE.REALLY_WANT, label: "Really want", short: "😍" },
  { value: VOTE.INTERESTED, label: "Interested", short: "👍" },
  { value: VOTE.MAYBE, label: "Maybe", short: "😐" },
  { value: VOTE.RATHER_NOT, label: "Rather not", short: "👎" },
];

export function voteLabel(value) {
  const opt = VOTE_OPTIONS.find((o) => o.value === value);
  return opt?.label || "No vote";
}

/**
 * Aggregate votes for one game.
 * @param {Record<string, number>} votesByUid
 */
export function summarizeVotes(votesByUid = {}) {
  const entries = Object.entries(votesByUid).filter(([, v]) => v != null && v !== VOTE.NO_VOTE);
  const all = Object.values(votesByUid).filter((v) => v != null);
  const counts = {
    reallyWant: 0,
    interested: 0,
    maybe: 0,
    ratherNot: 0,
    noVote: 0,
  };
  for (const v of all) {
    if (v === VOTE.REALLY_WANT) counts.reallyWant += 1;
    else if (v === VOTE.INTERESTED) counts.interested += 1;
    else if (v === VOTE.MAYBE) counts.maybe += 1;
    else if (v === VOTE.RATHER_NOT) counts.ratherNot += 1;
    else counts.noVote += 1;
  }

  const sum = entries.reduce((acc, [, v]) => acc + v, 0);
  const avg = entries.length ? sum / entries.length : null;
  const positive = counts.reallyWant + counts.interested;
  const voterCount = entries.length;

  return { counts, sum, avg, positive, voterCount, rawCount: all.length };
}

/**
 * Build three ranking perspectives — no single winner; group picks.
 * @param {Array<{ bggId: string, title: string, votes: Record<string, number> }>} games
 * @param {number} memberCount
 */
export function rankTableGames(games, memberCount = 0) {
  const rows = games.map((game) => {
    const summary = summarizeVotes(game.votes || {});
    return { game, ...summary };
  });

  const mostLoved = [...rows]
    .filter((r) => r.voterCount > 0)
    .sort((a, b) => {
      if ((b.avg ?? -999) !== (a.avg ?? -999)) return (b.avg ?? -999) - (a.avg ?? -999);
      return b.counts.reallyWant - a.counts.reallyWant;
    });

  const safestPick = [...rows]
    .filter((r) => r.voterCount > 0)
    .sort((a, b) => {
      if (a.counts.ratherNot !== b.counts.ratherNot) return a.counts.ratherNot - b.counts.ratherNot;
      // Among low-veto games, prefer higher average
      if ((b.avg ?? -999) !== (a.avg ?? -999)) return (b.avg ?? -999) - (a.avg ?? -999);
      return b.positive - a.positive;
    });

  const broadAppeal = [...rows]
    .filter((r) => r.voterCount > 0)
    .sort((a, b) => {
      const aCoverage = memberCount > 0 ? a.positive / memberCount : a.positive;
      const bCoverage = memberCount > 0 ? b.positive / memberCount : b.positive;
      if (bCoverage !== aCoverage) return bCoverage - aCoverage;
      if (a.counts.ratherNot !== b.counts.ratherNot) return a.counts.ratherNot - b.counts.ratherNot;
      return (b.avg ?? -999) - (a.avg ?? -999);
    });

  return { mostLoved, safestPick, broadAppeal, rows };
}

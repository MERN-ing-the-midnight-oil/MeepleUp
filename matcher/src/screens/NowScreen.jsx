import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { createTable } from "../services/tables.js";
import { hasSubmittedCollection, readSubmittedCollection } from "../services/collectionGate.js";
import { openGameCollection } from "../services/openCollection.js";
import { anchorReaction, canResumeQuiz, quizDeckForPile } from "../services/quizDeck.js";
import { buildTasteProfile, memberProfileFromAnchors } from "../services/tasteProfile.js";
import { useTaste } from "../taste.jsx";

const REACTION_LABEL = {
  love: "Love",
  like: "Like",
  not: "No Thanks",
  skip: "Not sure/never played",
  unsure: "Not sure/never played",
};

function topTags(items, key, limit = 4) {
  const counts = new Map();
  for (const item of items) {
    for (const tag of item[key] || []) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([tag, count]) => `${tag} (${count})`);
}

function TasteProfilePanel({ anchors }) {
  const profile = buildTasteProfile(anchors);
  const weight = profile.averageWeight == null ? null : profile.averageWeight.toFixed(1);
  return (
    <section className="panel">
      <h2>Your taste profile</h2>
      <p className="muted">
        Loved games count as hearts. Liked games count as ones you know.
        Beeple uses both, the same way it reads a collection.
      </p>
      {weight ? <p>Comfortable around weight {weight}.</p> : null}
      {profile.publishers.length ? (
        <p className="muted">Publishers: {profile.publishers.map((item) => item.label).join(", ")}</p>
      ) : null}
      {profile.mechanics.length ? (
        <p className="muted">Mechanics: {profile.mechanics.map((item) => item.label).join(", ")}</p>
      ) : null}
      {profile.categories.length ? (
        <p className="muted">Themes: {profile.categories.map((item) => item.label).join(", ")}</p>
      ) : null}
      {!profile.loved.length && !profile.liked.length ? (
        <p className="muted">No loved or liked games yet. Retake the quiz to give Beeple something to match.</p>
      ) : null}
    </section>
  );
}

function DevQuizResults({ quizLog }) {
  const loved = quizLog.filter((item) => item.reaction === "love");
  const liked = quizLog.filter((item) => item.reaction === "like");
  const disliked = quizLog.filter((item) => item.reaction === "not");
  const unknown = quizLog.filter((item) => item.reaction === "skip" || item.reaction === "unsure");
  const positives = [...loved, ...liked];
  const mechanics = topTags(positives, "mechanics");
  const categories = topTags(positives, "categories");

  return (
    <aside className="dev-panel" aria-label="Temporary quiz results">
      <p className="dev-panel__label">Temporary dev readout</p>
      <h2>Quiz results</h2>
      <p className="muted">
        {loved.length} love · {liked.length} like · {disliked.length} no thanks · {unknown.length} not sure/never played
        {quizLog.length ? ` · ${quizLog.length} cards` : ""}
      </p>
      {mechanics.length ? (
        <p className="muted">Mechanics you enjoy: {mechanics.join(", ")}</p>
      ) : null}
      {categories.length ? (
        <p className="muted">Themes you enjoy: {categories.join(", ")}</p>
      ) : null}
      {quizLog.length ? (
        <ol className="dev-panel__log">
          {quizLog.map((item, index) => (
            <li key={`${item.bggId}-${index}`}>
              <span className={`dev-reaction dev-reaction--${item.reaction}`}>
                {REACTION_LABEL[item.reaction] || item.reaction}
              </span>
              <span className="dev-panel__title">{item.title}</span>
              <span className="dev-panel__meta">
                {[
                  item.averageWeight != null && `weight ${Number(item.averageWeight).toFixed(1)}`,
                  item.publisher,
                  (item.mechanics || []).slice(0, 2).join(", "),
                ].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">Retake the quiz to fill this card-by-card log.</p>
      )}
    </aside>
  );
}

export function NowScreen() {
  const navigate = useNavigate();
  const { ensureSession } = useAuth();
  const { anchors, hasCompletedQuiz, quizLog, draft, saveDraft, setTonight } = useTaste();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pileIds = (readSubmittedCollection()?.games || []).map((game) => game.bggId);
  const canResume = canResumeQuiz({
    draft,
    quizLog,
    limit: quizDeckForPile(pileIds).length,
  });
  const collectionReady = hasSubmittedCollection();

  const retakeQuiz = () => {
    saveDraft([]);
    navigate("/quiz?fresh=1");
  };

  const lovedTitles = anchors.filter((anchor) => anchorReaction(anchor) === "love").map((anchor) => anchor.title);
  const likedTitles = anchors.filter((anchor) => anchorReaction(anchor) === "like").map((anchor) => anchor.title);

  const showGames = async () => {
    setBusy(true);
    setError("");
    try {
      await openGameCollection({ ensureSession, navigate });
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not start.");
    } finally {
      setBusy(false);
    }
  };

  const startTable = async () => {
    setBusy(true);
    setError("");
    try {
      setTonight({ time: null, effort: null });
      const user = await ensureSession();
      const name = window.prompt("Your first name at this table (optional)") || "";
      const tableId = await createTable(user, {
        displayName: name,
        profile: hasCompletedQuiz ? memberProfileFromAnchors(anchors) : null,
      });
      navigate(`/t/${tableId}`);
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not start a table.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen">
      <header className="page-header">
        <Link to="/" className="back">← Home</Link>
        <h1>We’re deciding what to play right now</h1>
        {hasCompletedQuiz ? (
          <p>
            {lovedTitles.length || likedTitles.length
              ? `Quiz saved. You ${[
                lovedTitles.length ? `loved ${lovedTitles.slice(0, 3).join(", ")}` : "",
                likedTitles.length ? `liked ${likedTitles.slice(0, 3).join(", ")}` : "",
              ].filter(Boolean).join(" and ")}.`
              : "Quiz saved. Retake it if you want Matcher to learn the games you enjoy."}
          </p>
        ) : collectionReady ? (
          <p>
            The games you’re choosing from are in. The survey learns which of them this group enjoys.
          </p>
        ) : (
          <p>
            Show the games you’re choosing from first. The survey stays closed until that pile is submitted.
          </p>
        )}
      </header>

      {hasCompletedQuiz ? (
        <>
          <TasteProfilePanel anchors={anchors} />

          <div className="stack-actions">
            <button
              type="button"
              className="btn btn--primary btn--xl"
              disabled={busy}
              onClick={startTable}
            >
              {busy ? "Starting…" : "Start a table"}
            </button>
            {collectionReady ? (
              <div className={`quiz-actions${canResume ? "" : " quiz-actions--single"}`}>
                <button type="button" className="btn btn--ghost" onClick={retakeQuiz}>
                  Retake the quiz
                </button>
                {canResume ? (
                  <Link className="btn btn--ghost" to="/quiz?resume=1">Resume quiz</Link>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                className="btn btn--ghost"
                disabled={busy}
                onClick={showGames}
              >
                {busy ? "Starting…" : "Photograph your games"}
              </button>
            )}
          </div>
          <DevQuizResults quizLog={quizLog} />
          {error ? <p className="status-line is-error">{error}</p> : null}
          <p className="hero__hint">
            At the table, anyone can scan the games in front of you. Beeple totals the group and names a few to play.
          </p>
        </>
      ) : (
        <div className="stack-actions">
          {collectionReady ? (
            <Link className="btn btn--primary btn--xl" to="/quiz">
              Take the survey
            </Link>
          ) : (
            <button
              type="button"
              className="btn btn--primary btn--xl home-start"
              disabled={busy}
              onClick={showGames}
            >
              {busy ? "Starting…" : "Photograph your games"}
            </button>
          )}
          {error ? <p className="status-line is-error">{error}</p> : null}
        </div>
      )}
    </div>
  );
}

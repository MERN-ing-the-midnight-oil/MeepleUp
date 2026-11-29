import { useEffect, useId, useRef, useState } from "react";
import { useTaste } from "../taste.jsx";

function MeepleIcon() {
  return (
    <svg className="meeple-icon" viewBox="0 0 64 64" aria-hidden="true">
      <path
        fill="currentColor"
        d="M32 4c-6 0-10 5-10 11 0 4 2 7 4 9-8 2-14 8-14 16v6c0 2 2 4 4 4h4l2 10h4l-2-10h4l4 10h4l-2-10h4l2 10h4l-2-10h4c2 0 4-2 4-4v-6c0-8-6-14-14-16 2-2 4-5 4-9 0-6-4-11-10-11z"
      />
    </svg>
  );
}

export function PlayerSwitch() {
  const { playerName, players, playerId, claimCurrentName, addPlayer, switchPlayer } = useTaste();
  const [open, setOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [nextName, setNextName] = useState("");
  const addRef = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return undefined;
    addRef.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!playerName) {
    const commit = (event) => {
      event.preventDefault();
      claimCurrentName(draftName);
    };
    return (
      <form className="player-chip player-chip--naming" onSubmit={commit}>
        <MeepleIcon />
        <input
          aria-label="Your name"
          placeholder="Your name"
          value={draftName}
          autoFocus
          autoComplete="nickname"
          enterKeyHint="done"
          onChange={(event) => setDraftName(event.target.value)}
        />
        <button type="submit" className="player-chip__go">
          Start
        </button>
      </form>
    );
  }

  const addSomeone = (event) => {
    event.preventDefault();
    const name = nextName.trim();
    if (!name) return;
    addPlayer(name);
    setNextName("");
    setOpen(false);
  };

  return (
    <div className="player-switch">
      {open ? (
        <button
          type="button"
          className="player-menu__backdrop"
          aria-label="Close people"
          onClick={() => setOpen(false)}
        />
      ) : null}
      <button
        type="button"
        className="player-chip"
        aria-label={`${playerName}, switch person`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <MeepleIcon />
        <span className="player-chip__name">{playerName}</span>
      </button>
      {open ? (
        <div className="player-menu" id={menuId} role="dialog" aria-label="People on this phone">
          <p className="player-menu__label">On this phone</p>
          <ul className="player-menu__people">
            {players.map((player) => (
              <li key={player.id}>
                <button
                  type="button"
                  className="player-menu__person"
                  aria-current={player.id === playerId ? "true" : undefined}
                  onClick={() => {
                    switchPlayer(player.id);
                    setOpen(false);
                  }}
                >
                  <MeepleIcon />
                  <span>{player.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={addSomeone}>
            <input
              ref={addRef}
              aria-label="Add someone else"
              placeholder="Add someone else"
              value={nextName}
              autoComplete="off"
              onChange={(event) => setNextName(event.target.value)}
            />
            <button type="submit" className="btn btn--primary btn--small">
              Add
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

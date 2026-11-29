import { VOTE_OPTIONS } from "../services/votes.js";

export function VoteButtons({ value, onChange, disabled }) {
  return (
    <div className="vote-row" role="group" aria-label="Your interest">
      {VOTE_OPTIONS.map((opt) => {
        const on = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            className={`vote-btn ${on ? "is-on" : ""} vote-btn--${opt.value}`}
            disabled={disabled}
            aria-pressed={on}
            title={opt.label}
            onClick={() => onChange(on ? 0 : opt.value)}
          >
            <span className="vote-btn__icon" aria-hidden>{opt.short}</span>
            <span className="vote-btn__label">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

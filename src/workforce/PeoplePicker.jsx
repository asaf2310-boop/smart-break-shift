import { useState } from "react";
import { Search, UserPlus, UsersRound } from "lucide-react";
import { Avatar, Badge, EmptyState } from "./ui";

export function SearchBox({ value, onChange, label = "חיפוש נציג", action }) {
  const field = (
    <label className="wf-search">
      <Search aria-hidden />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} enterKeyHint="search" />
    </label>
  );
  return action ? (
    <div className="wf-searchbar">
      {field}
      {action}
    </div>
  ) : (
    field
  );
}

/** Searchable list. Each option: { name, hint, tone, disabled }. */
export default function PeoplePicker({ options, onPick, busy }) {
  const [query, setQuery] = useState("");
  const shown = options.filter((o) => o.name.includes(query.trim()));
  return (
    <div className="wf-picker">
      <SearchBox value={query} onChange={setQuery} />
      {shown.length ? (
        <ul>
          {shown.map((o) => (
            <li key={o.name}>
              <button type="button" className="wf-row wf-row--link" disabled={busy || o.disabled} onClick={() => onPick(o.name)}>
                <Avatar name={o.name} size="sm" muted={o.disabled} />
                <span className="wf-row__text">
                  <strong>{o.name}</strong>
                </span>
                {o.hint && <Badge tone={o.tone}>{o.hint}</Badge>}
                {!o.disabled && <UserPlus aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={UsersRound} title={query ? "לא נמצאו נציגים" : "אין נציגים פנויים"} />
      )}
    </div>
  );
}

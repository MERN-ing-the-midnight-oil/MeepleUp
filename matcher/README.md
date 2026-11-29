# Meeple Matcher (web)

Impromptu table picker for conventions and open gaming.

## Table flow (primary)

1. **Start a table** → show **QR** (join secret)
2. Anyone at the table can **scan a stack** → shared BGG list (Firestore)
3. Vote MeepleUp-style: Really want / Interested / Maybe / Rather not
4. **Rankings** show three readings (no single winner): Most loved, Safest pick, Broad appeal
5. Soft **Make an account** prompt after rankings — guests warned that personal data is browser-local without an account

## Dev

```bash
npm run matcher
```

Vite: `0.0.0.0:5174`. Phones need the **Network** URL (same Wi‑Fi).

### Firebase checklist

1. **Authentication → Anonymous**: enable
2. Deploy rules: `npx firebase deploy --only firestore:rules` (includes `matcherTables`)
3. Root `.env` Firebase + BGG token; callables `callClaude`, `bggLookup`

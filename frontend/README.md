# frontend

Next.js 16 static export for the art platform. Brand name lives in `src/config/brand.ts`.

```
NEXT_PUBLIC_PROFILE=onyx-1    # which ../deploy/chains/<profile>.json to build against (default onyx-1 = live sinopia3);
                              # onyx-1.sinopia4 = the sinopia4 rehearsal core (local builds until the site switch, plan §4 R9)
NEXT_PUBLIC_CHAIN_ID=onyx-1   # older name of the same switch, used when NEXT_PUBLIC_PROFILE is unset
NEXT_PUBLIC_MOCK=1            # serve every screen from the mock realm adapter
```

Profiles are listed in `src/config/chain.ts` (`PROFILES`); the profile's `coreVersion`
(`"sinopia-core/4"` or absent = 3) selects the core API (`src/chain/coreApi.ts`). A local
sinopia4 build: `NEXT_PUBLIC_PROFILE=onyx-1.sinopia4 npm run dev`.

| script | |
|---|---|
| `npm run dev` | dev server |
| `npm run build` / `build:mock` | static export to `out/` + `out/_csp.conf` (nginx `include`) |
| `npm run serve` | serve `out/` on :4310 with the generated CSP header |
| `npm run lint` · `typecheck` · `test` | eslint · tsc · vitest |

Layers: `src/config` (brand, chain profile) → `src/chain` (RPC failover, qeval parsing,
indexer, Adena, tx pipeline, sanitizer, provenance/verify, `realms.ts` = the only realm
boundary with live and mock adapters) → `src/data` (TanStack Query hooks) →
`src/components` → `src/app` routes (`/`, `/explore`, `/collection?c=`, `/token?c=&t=`,
`/mint?c=`, `/studio?engine=`), each with an `error.tsx`.

`src/engines/genesis.ts` is a byte-exact TypeScript port of the genesis engine used only for
labelled local previews in Studio; token pages always show chain output.
Realm JSON shapes the frontend expects are in `src/chain/schemas.ts`.

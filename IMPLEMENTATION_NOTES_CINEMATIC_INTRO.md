# LEON cinematic introduction integration

## What changed
- Added `frontend/src/components/cinematic/LeonIntro.tsx`.
- Replaced the former 4.5-second two-image intro in `frontend/src/App.tsx` with the staged cinematic component.
- Added a replay action under Appearance settings.
- Added the cinematic layout, typography, transitions, particle canvas and responsive/reduced-motion rules to `frontend/src/styles.css`.
- Preserved the existing authentication flow, Supabase client, backend API, routes/views and dashboard components.

## Sequence
Darkness -> gathering particles -> celestial presence -> alignment -> L.E.O.N wordmark and full expansion -> starburst -> existing cosmic desktop artwork -> dashboard reveal.

The intro uses the existing `/public/leon/` artwork and a lightweight Canvas particle layer. It runs once per browser tab/session after successful authentication, can be skipped, and can be replayed from Appearance settings. It does not change backend or database code.

## Apply
1. Back up the current `C:\LEON_Foundation` folder.
2. Extract this archive into a separate review folder first, then compare it with your project.
3. Copy the updated `frontend\src\App.tsx`, `frontend\src\styles.css`, and the new `frontend\src\components\cinematic\LeonIntro.tsx` into the matching locations in your project.
4. Keep your existing `.env` and `.env.local` files; they are not included in this archive.
5. Run `npm install` if needed, then `npm run build` from `frontend`.

## Verification limitation
The project dependencies were not present in the supplied archive, and dependency installation could not complete in this environment. Therefore a full TypeScript/Vite build and browser visual test have not been verified here. The global TypeScript check could not resolve React type definitions without the project dependencies.

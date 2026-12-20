# LEON LEARN Companion (prototype)

This is a read-only Chrome Manifest V3 companion for Waterloo LEARN. It is the first integration slice informed by the public WATnow implementation.

## Current behavior

1. The student opens and signs into `https://learn.uwaterloo.ca` in Chrome.
2. The student opens this extension and explicitly starts an export.
3. A content script makes same-origin GET requests to Brightspace API routes using the student's existing browser session.
4. It exports a local `leon-learn-export.json` containing a limited identity display name, accessible course identifiers/names/links, and dated course items.
5. The extension does not upload data to LEON, read passwords, read or export cookies, or make write requests to LEARN.

The current prototype reads API version metadata, the current user's identity, active course enrollments, and the cross-course due-items feed. It does not yet cover tool-specific fallback routes for dropboxes, quizzes, discussions, calendar events, or submission status. Some Brightspace tenants may paginate or shape responses differently; real Waterloo student-session verification is required.

## Load unpacked

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Select **Load unpacked** and choose this `integrations/learn-companion` directory.
4. Open `https://learn.uwaterloo.ca` in the active tab and sign in normally.
5. Select the LEON LEARN Companion toolbar icon, then **Scan current LEARN session**.
6. Save the JSON export when prompted.

## Security boundaries

- The extension is limited to the Waterloo LEARN origin.
- It sends only GET requests to paths beginning `/d2l/api/`.
- It does not request broad browsing-history, cookie, or credential permissions.
- The export remains on the student's device until the student chooses to import it into LEON.
- Do not send the export to support or commit it to source control. It can contain private course information.

## Next implementation steps

- Add a LEON import preview for this exact versioned JSON contract.
- Match source course IDs to the user's existing LEON courses and show all proposed changes before applying them.
- Persist stable source identities for imported assignments and make repeat imports idempotent.
- Add explicit changed-date previews and a disconnect/remove-imported-data workflow.
- Expand the reader with individually verified Brightspace tool endpoints and robust pagination.
- Add automated fixture tests for parsing, duplicate handling, and changed/missing records.

This prototype is not yet a production connector and has not been verified against the user's live Waterloo LEARN session.
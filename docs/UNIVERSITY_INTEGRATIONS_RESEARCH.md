# University integration research: Waterloo LEARN and Crowdmark

Research snapshot: 2026-12-20

## Executive decision

LEON must not require a separate browser extension, companion app, or manually installed helper as part of its current student workflow. The browser-companion prototype was an exploratory experiment only and has been removed from the active implementation.

The preferred long-term path is an integration that works directly inside the LEON web app through an institution-approved, student-authorized API flow. If that is not available, LEON may support a user-initiated file import from an export that LEARN itself provides, with a preview and explicit approval before saving. Do not scrape browser sessions, collect passwords or cookies, or rely on undocumented endpoints.

## Waterloo LEARN

- Waterloo identifies LEARN as its Brightspace-based learning management system and centrally licensed/managed service.
- Waterloo's integration guidance says third-party tools are reviewed through its privacy and security processes. General LEARN integration questions go to learnhelp@uwaterloo.ca.
- D2L distinguishes LTI from REST: LTI is a standardized launch/context mechanism; REST exposes LMS objects such as courses, memberships, content, assessments, grades and announcements.
- LEON's use case (read a student's own courses, assignment deadlines and relevant course work) is a REST data-access use case, not merely an LTI launch.
- A production REST integration requires an institution-registered/approved application, an agreed OAuth/API authorization flow, explicit scopes/permissions and a supported API base URL. Do not assume a student can self-register a client or that a generic D2L tenant's app-registration flow is enabled at Waterloo.
- Required discovery with Waterloo IST/LEARN support: approved student-authorized OAuth flow, developer application registration, supported Brightspace API version/base URL, scopes/endpoints permitted for student accounts, rate limits, and privacy/security review requirements.

Official references:
- Waterloo LEARN service and integration guidance: https://uwaterloo.ca/educational-technology-hub/catalogs/centrally-supported-tools/learn
- Waterloo LEARN privacy and third-party tool data-sharing guidance: https://uwaterloo.atlassian.net/wiki/spaces/ISTKB/pages/44088164615/LEARN+Privacy+information+and+other+tools
- D2L explanation of LTI vs REST: https://docs.blackboard.com/docs/blackboard/rest-apis/getting-started/lti-or-rest

## Crowdmark

- Crowdmark documents two Brightspace integration models: historical API-based course integration and newer LTI 1.3 integration.
- In the documented LTI workflow, an instructor adds a Crowdmark module/link to the LMS course. The first launch connects the course; course roster/team synchronization is initiated within Crowdmark by instructors. This is not a general-purpose student OAuth API for LEON.
- Crowdmark states that assessments may not automatically appear in the LMS. Students access assessments through Crowdmark or an instructor-provided LMS link. Students may see assignments/grades only after instructors distribute an assessment or return graded work.
- Crowdmark says historical API integrations were provided to institutions and that authorized instructors can access score data through an API; its published material directs API experimentation requests to support. This does not establish that a student-facing third-party app can obtain an API key or read an individual student's submissions/grades.
- Therefore, do not scrape Crowdmark pages or use undocumented endpoints. First request written confirmation from Crowdmark about an approved student-authorized API, supported endpoints, token model, scopes and terms. If unavailable, provide safe course/assessment links and user-directed navigation only.

Official references:
- Crowdmark Brightspace integration models and student access: https://www.crowdmark.com/help/how-does-crowdmark-work-with-brightspace/
- Crowdmark API vs LTI 1.3: https://www.crowdmark.com/help/api-vs-lti-1-3/
- Crowdmark student access to assignments and grades: https://www.crowdmark.com/help/accessing-assignments-and-grades/
- Crowdmark API access information for authorized instructors: https://www.crowdmark.com/blog/productivity-flexibility-and-insight-from-crowdmark/

## WATnow technical reference

The public WATnow repository (https://github.com/EricJujianZou/watnow) was reviewed as a technical reference. It demonstrates a browser-extension approach that reads Brightspace data through a student's authenticated browser session. This is not an integration approach LEON will require or ship in the current product. WATnow's implementation is not evidence of Waterloo endorsement, nor does it establish that every route is supported for every student account. LEON will not copy its source code or depend on its extension.

## Preferred LEON implementation sequence

1. Ask Waterloo IST/LEARN support for the approved student-authorized OAuth/API integration model and application registration requirements.
2. If an approved API flow is available, implement it directly in the LEON web app with a secure backend authorization-code flow, state/PKCE as required, least-privilege read-only scopes, and server-side encrypted token storage. Never request or store a WatIAM password.
3. If no suitable API flow is available, investigate whether LEARN offers a student-facing export format that LEON can import directly through its normal web interface. Make this a user-initiated file selection, not a separate extension.
4. For either path, start with courses and assignment deadlines. Normalize records using stable (user_id, source_system, source_identifier) identity and never overwrite student-created records.
5. Show a preview before first import and before applying changed fields. Make repeat imports idempotent and provide clear disconnect/removal behavior.
6. Investigate Crowdmark access independently. Until written access is confirmed, support safe link-out from a LEARN course and avoid representing Crowdmark as synced.
7. Add connector contract tests, ownership tests, token-refresh/revocation tests, duplicate/update tests and audit logging before enabling production sync.

## Current status and blockers

- No Waterloo LEARN API client credentials or approval details are present in this repository.
- No confirmed LEARN student export contract has been established for a direct web-app import.
- No Crowdmark student API credentials or documented student OAuth/API contract are present.
- The experimental browser companion has been removed and is not part of the supported product workflow.
- No connector credentials are requested or stored by this research step.
- The current Google Calendar integration is separate and must not be reused as an LMS authorization model.

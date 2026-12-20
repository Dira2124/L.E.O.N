# University integration research: Waterloo LEARN and Crowdmark

Research snapshot: 2026-12-20

## Executive decision

Do not implement browser-password scraping, session-cookie reuse, undocumented student endpoints, or a guessed OAuth flow for either service. Build only against institution-approved APIs and documented user-authorized flows.

The first supported integration target should be Waterloo LEARN (D2L Brightspace), subject to University of Waterloo approval and registered application credentials. Crowdmark should initially be treated as a course/assessment destination linked from LEARN, not as an independently authenticated student API integration.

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

## Proposed LEON integration sequence

1. Obtain Waterloo approval and the supported student OAuth/API registration details.
2. Implement LEARN OAuth authorization-code flow on the backend with state/PKCE as required by the approved provider flow; keep client secrets and refresh tokens server-side, encrypt tokens at rest, and never request or store a WatIAM password.
3. Start with least-privilege, read-only endpoints for the signed-in student's courses and assignments/deadlines. Do not import classmates' identities, rosters, private discussion content or grades unless separately approved and necessary.
4. Normalize source records into LEON with stable (user_id, source_system, source_identifier) identity, source timestamps, last-seen metadata and explicit update behavior. Never overwrite student-created records.
5. Add preview/approval before first import; show changed fields before updates; disconnect must revoke/delete stored credentials and provide a clear policy for already-imported copies.
6. Investigate Crowdmark API access independently. Until written access is confirmed, support safe link-out from a LEARN course and avoid representing it as synced.
7. Add connector contract tests, ownership tests, token-refresh/revocation tests, duplicate/update tests and audit logging before enabling production sync.

## Current status and blockers

- No Waterloo LEARN API client credentials or approval details are present in this repository.
- No Crowdmark student API credentials or documented student OAuth/API contract are present.
- No connector credentials are requested or stored by this research step.
- The current Google Calendar integration is separate and must not be reused as an LMS authorization model.

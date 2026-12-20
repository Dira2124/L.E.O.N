(() => {
  if (window.__leonLearnCompanionInstalled) return;
  window.__leonLearnCompanionInstalled = true;

  const API = "/d2l/api/";
  const timeoutMs = 20000;
  const iso = (value) => {
    if (!value) return null;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
  };
  const asArray = (value) => Array.isArray(value) ? value : [];
  const utc = (date) => date.toISOString();

  async function get(path) {
    if (!path.startsWith(API) || path.includes("..")) throw new Error("Blocked non-LEARN API request.");
    const response = await fetch(location.origin + path, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs)
    });
    const type = response.headers.get("content-type") || "";
    if (response.redirected || /\/d2l\/login/i.test(new URL(response.url).pathname)) {
      throw new Error("Your LEARN session appears to be signed out. Sign in and retry.");
    }
    if (response.status === 401 || response.status === 403) throw new Error("LEARN denied this read. Check that you are signed in and can access the course.");
    if (!response.ok) throw new Error(`LEARN returned HTTP ${response.status} for a read request.`);
    if (!type.includes("json")) throw new Error("LEARN did not return the expected JSON response.");
    return response.json();
  }

  async function readAllPages(firstPath, collectionKeys) {
    const all = [];
    let path = firstPath;
    for (let page = 0; path && page < 100; page++) {
      const payload = await get(path);
      let rows = [];
      for (const key of collectionKeys) {
        if (Array.isArray(payload?.[key])) { rows = payload[key]; break; }
      }
      all.push(...rows);
      const next = payload?.PagingInfo?.Bookmark || payload?.Next || null;
      const hasMore = payload?.PagingInfo?.HasMoreItems === true || Boolean(payload?.Next);
      if (!hasMore || !next) break;
      if (String(next).startsWith("/")) path = String(next);
      else {
        const u = new URL(path, location.origin);
        u.searchParams.set("bookmark", String(next));
        path = u.pathname + u.search;
      }
    }
    return all;
  }

  async function scan() {
    const versions = await get("/d2l/api/versions/");
    const lp = versions.find((v) => v.ProductCode === "lp")?.LatestVersion;
    const le = versions.find((v) => v.ProductCode === "le")?.LatestVersion;
    if (!lp || !le) throw new Error("Could not determine the LEARN API versions for this session.");

    const identity = await get(`/d2l/api/lp/${lp}/users/whoami`);
    const enrollmentPath = `/d2l/api/lp/${lp}/enrollments/myenrollments/?orgUnitTypeId=3&isActive=true`;
    const enrollments = await readAllPages(enrollmentPath, ["Items"]);
    const courses = enrollments
      .filter((row) => row?.Access?.CanAccess !== false && row?.OrgUnit?.Id != null)
      .map((row) => ({
        sourceId: String(row.OrgUnit.Id),
        code: String(row.OrgUnit.Code || row.OrgUnit.Name || "LEARN course").slice(0, 120),
        title: String(row.OrgUnit.Name || row.OrgUnit.Code || "LEARN course").slice(0, 240),
        homeUrl: row.OrgUnit.HomeUrl ? new URL(row.OrgUnit.HomeUrl, location.origin).href : null
      }));
    const uniqueCourses = [...new Map(courses.map((c) => [c.sourceId, c])).values()];
    const items = [];
    const now = new Date();
    const start = new Date(now.getTime() - 30 * 86400000);
    const end = new Date(now.getTime() + 365 * 86400000);

    for (let offset = 0; offset < uniqueCourses.length; offset += 100) {
      const group = uniqueCourses.slice(offset, offset + 100);
      const ids = group.map((c) => c.sourceId).join(",");
      const path = `/d2l/api/le/${le}/content/myItems/due/?orgUnitIdsCSV=${encodeURIComponent(ids)}&startDateTime=${encodeURIComponent(utc(start))}&endDateTime=${encodeURIComponent(utc(end))}`;
      const rows = await readAllPages(path, ["Objects", "Items"]);
      for (const row of rows) {
        const dueAt = iso(row.DueDate || row.EndDate);
        if (!dueAt || row.IsExempt === true) continue;
        const courseId = String(row.OrgUnitId ?? "");
        const course = uniqueCourses.find((c) => c.sourceId === courseId);
        if (!course) continue;
        const kind = ({3:"dropbox",4:"quiz",5:"discussion",6:"discussion"})[row.ActivityType] || "content";
        items.push({
          sourceId: String(row.ItemId ?? row.ItemUrl ?? `${courseId}:${row.ItemName || "item"}`),
          courseSourceId: courseId,
          title: String(row.ItemName || "LEARN course item").slice(0, 300),
          kind,
          dueAt,
          opensAt: iso(row.StartDate),
          url: row.ItemUrl ? new URL(row.ItemUrl, location.origin).href : course.homeUrl,
          source: "waterloo_learn"
        });
      }
    }

    return {
      schema: "leon.learn-export.v1",
      exportedAt: new Date().toISOString(),
      source: { system: "waterloo_learn", platform: "D2L Brightspace", mode: "student_browser_session", readOnly: true },
      student: { displayName: [identity.FirstName, identity.LastName].filter(Boolean).join(" ") || null },
      courses: uniqueCourses,
      items: [...new Map(items.map((item) => [`${item.courseSourceId}:${item.sourceId}`, item])).values()]
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "LEON_LEARN_EXPORT") return false;
    scan().then((data) => sendResponse({ ok: true, data })).catch((error) => {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : "LEARN export failed." });
    });
    return true;
  });
})();
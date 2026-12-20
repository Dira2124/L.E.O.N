const button = document.getElementById("scan");
const status = document.getElementById("status");

button.addEventListener("click", async () => {
  button.disabled = true;
  status.textContent = "Looking for an open Waterloo LEARN tab...";
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (!tab?.id || !tab.url?.startsWith("https://learn.uwaterloo.ca/")) {
      throw new Error("Open learn.uwaterloo.ca in the active tab, sign in, and try again.");
    }
    const result = await chrome.tabs.sendMessage(tab.id, { type: "LEON_LEARN_EXPORT" });
    if (!result?.ok) throw new Error(result?.error || "LEARN could not be read.");
    const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({
      url,
      filename: "leon-learn-export.json",
      saveAs: true
    });
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    status.textContent = `Export ready: ${result.data.courses.length} courses and ${result.data.items.length} dated items.`;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Export failed.";
  } finally {
    button.disabled = false;
  }
});
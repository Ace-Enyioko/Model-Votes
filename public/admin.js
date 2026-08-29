const $ = (selector) => document.querySelector(selector);
let adminKey = "";

function authHeaders() {
  return { Authorization: `Bearer ${adminKey}`, "Content-Type": "application/json" };
}

async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...authHeaders(), ...options.headers } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Request failed.");
  return body;
}

function showError(message) {
  $("#error").textContent = message || "";
}

function render(data) {
  const windowState = data.votingWindow;
  const end = windowState.lockUntil
    ? new Date(windowState.lockUntil).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
    : "—";
  $("#statusCard").className = `status-card ${windowState.open ? "open" : "closed"}`;
  $("#statusCard").innerHTML = `
    <span class="status-dot"></span>
    <div><small>PUBLIC VOTING</small><strong>${windowState.open ? "OPEN" : "CLOSED"}</strong></div>
    <span class="status-end">${windowState.open ? `ENDS ${end}` : "WAITING FOR ACTIVATION"}</span>
  `;
  $("#lockMinutes").value = windowState.lockMinutes || 1440;
  $("#metrics").innerHTML = (data.counts.length ? data.counts : [{ category: "all", votes: 0 }]).map((item) => `
    <div><small>${item.category.toUpperCase()} VOTES</small><strong>${Number(item.votes).toLocaleString()}</strong></div>
  `).join("") + `<div><small>ALL VOTES</small><strong>${Number(data.totalVotes).toLocaleString()}</strong></div>`;
}

async function loadStatus() {
  showError("");
  try {
    const data = await api("/api/admin/status");
    $("#authBlock").classList.add("hidden");
    $("#dashboard").classList.remove("hidden");
    render(data);
  } catch (error) {
    showError(error.message);
  }
}

$("#unlockButton").addEventListener("click", () => {
  adminKey = $("#adminKey").value.trim();
  if (!adminKey) return showError("Enter the admin key to continue.");
  loadStatus();
});
$("#adminKey").addEventListener("keydown", (event) => {
  if (event.key === "Enter") $("#unlockButton").click();
});
$("#openButton").addEventListener("click", async () => {
  const lockMinutes = Number($("#lockMinutes").value);
  if (!Number.isFinite(lockMinutes) || lockMinutes < 1 || lockMinutes > 10080) {
    return showError("Choose a lock period between 1 and 10,080 minutes.");
  }
  try {
    const data = await api("/api/admin/voting-window", {
      method: "POST",
      body: JSON.stringify({ action: "open", lockMinutes }),
    });
    render({ ...data, counts: [], totalVotes: 0 });
    await loadStatus();
  } catch (error) { showError(error.message); }
});
$("#closeButton").addEventListener("click", async () => {
  try {
    const data = await api("/api/admin/voting-window", {
      method: "POST",
      body: JSON.stringify({ action: "close" }),
    });
    render({ ...data, counts: [], totalVotes: 0 });
    await loadStatus();
  } catch (error) { showError(error.message); }
});
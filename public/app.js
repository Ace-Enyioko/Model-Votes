const state = {
  category: window.location.pathname.toLowerCase().includes("female") ? "female" : "male",
  contestants: [],
  results: [],
  votedCategories: [],
  votingWindow: { open: false, lockUntil: null, lockMinutes: 1440 },
  selected: null,
};

const $ = (selector) => document.querySelector(selector);
const grid = $("#contestantGrid");
const leaderboard = $("#leaderboard");
const dialog = $("#voteDialog");
const toast = $("#toast");

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  }[char]));
}

function formatNumber(number) {
  return new Intl.NumberFormat("en-US").format(number);
}

function showToast(message, kind = "") {
  toast.textContent = message;
  toast.className = `toast is-visible ${kind}`;
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => { toast.className = "toast"; }, 4200);
}

function setRoute(category, replace = false) {
  state.category = category;
  const target = `/${category}`;
  if (window.location.pathname !== target) {
    window.history[replace ? "replaceState" : "pushState"]({}, "", target);
  }
  document.title = `Modeling Vote — ${category === "male" ? "Male" : "Female"} Division`;
  $("#routeLabel").textContent = `${category.toUpperCase()} DIVISION`;
  $("#otherRoute").href = category === "male" ? "/female" : "/male";
  $("#otherRoute").innerHTML = `VIEW ${category === "male" ? "FEMALE" : "MALE"} DIVISION <span>↗</span>`;
  document.querySelectorAll("[data-route]").forEach((link) => {
    link.classList.toggle("active", link.dataset.route === category);
  });
  loadDivision();
}

async function getJson(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error || "Something went wrong.");
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body;
}

function renderContestants() {
  const voted = state.votedCategories.includes(state.category);
  const canVote = state.votingWindow.open && !voted;
  grid.innerHTML = state.contestants.map((candidate, index) => `
    <article class="candidate-card ${index === 0 ? "featured" : ""}" style="--accent:${candidate.accent}">
      <div class="candidate-image-wrap">
        <img class="candidate-image" src="${escapeHtml(candidate.image_url)}" alt="${escapeHtml(candidate.name)} portrait" loading="${index > 1 ? "lazy" : "eager"}" />
        <div class="image-overlay"></div>
        <span class="candidate-index">0${index + 1}</span>
        <span class="vote-state">${voted ? "VOTED" : canVote ? "VOTE" : "CLOSED"} <span>↗</span></span>
      </div>
      <div class="candidate-info">
        <div>
          <h3>${escapeHtml(candidate.name)}</h3>
          <p>${escapeHtml(candidate.handle)}</p>
        </div>
        <span class="candidate-city">${escapeHtml(candidate.city)} / ${candidate.age}</span>
      </div>
      <button class="card-button" data-candidate="${escapeHtml(candidate.id)}" ${canVote ? "" : "disabled"} aria-label="${voted ? "Already voted" : canVote ? `Vote for ${escapeHtml(candidate.name)}` : "Voting is closed"}"></button>
    </article>
  `).join("");
}

function renderWindowStatus() {
  const bar = $("#voteWindowBar");
  if (!state.votingWindow.open) {
    bar.className = "vote-window-bar is-closed";
    bar.innerHTML = `<span class="window-dot"></span><strong>VOTING IS CLOSED</strong><span>The admin will open this division when the round begins.</span>`;
    return;
  }
  const end = new Date(state.votingWindow.lockUntil);
  bar.className = "vote-window-bar is-open";
  bar.innerHTML = `<span class="window-dot"></span><strong>VOTING IS OPEN</strong><span>Lock period ends ${end.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.</span>`;
}

function renderResults() {
  const top = state.results.slice(0, 4);
  leaderboard.innerHTML = top.map((result, index) => `
    <div class="leader-row ${index === 0 ? "leader-row-top" : ""}">
      <span class="leader-rank">${String(result.rank).padStart(2, "0")}</span>
      <div class="leader-name"><strong>${escapeHtml(result.name)}</strong><span>${result.percentage}% of votes</span></div>
      <div class="leader-bar"><span style="width:${Math.max(result.percentage, result.votes ? 3 : 0)}%"></span></div>
      <strong class="leader-votes">${formatNumber(result.votes)}</strong>
    </div>
  `).join("") + `
    <div class="total-votes"><span>DIVISION TOTAL</span><strong>${formatNumber(state.results.reduce((sum, item) => sum + item.votes, 0))} <small>votes</small></strong></div>
  `;
}

function openVote(candidate) {
  if (state.votedCategories.includes(state.category)) {
    showToast("Your vote in this division is already locked.", "info");
    return;
  }
  state.selected = candidate;
  $("#dialogImage").src = candidate.image_url;
  $("#dialogImage").alt = `${candidate.name} portrait`;
  $("#dialogName").textContent = candidate.name;
  $("#dialogHandle").textContent = candidate.handle;
  $("#dialogCategory").textContent = state.category;
  $("#confirmVote").disabled = false;
  dialog.showModal();
}

async function submitVote() {
  if (!state.selected) return;
  const button = $("#confirmVote");
  button.disabled = true;
  button.innerHTML = "SAVING YOUR VOTE <span>...</span>";
  try {
    await getJson("/api/votes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Vote-Intent": "modeling-vote" },
      body: JSON.stringify({ category: state.category, contestantId: state.selected.id }),
    });
    state.votedCategories.push(state.category);
    dialog.close();
    showToast("Your vote is locked in. Thank you for showing up.", "success");
    renderContestants();
    await refreshResults();
  } catch (error) {
    if (error.status === 409) {
      state.votedCategories.push(state.category);
      renderContestants();
      dialog.close();
      showToast("This device has already voted in this division.", "info");
    } else {
      showToast(error.message, "error");
      button.disabled = false;
      button.innerHTML = "LOCK IN MY VOTE <span>→</span>";
    }
  }
}

async function refreshResults() {
  try {
    const data = await getJson(`/api/results?category=${state.category}`);
    state.results = data.results;
    renderResults();
  } catch (error) {
    leaderboard.innerHTML = `<p class="inline-error">${escapeHtml(error.message)}</p>`;
  }
}

async function loadDivision() {
  grid.innerHTML = `<div class="loading-card">Loading the ${state.category} shortlist<span>...</span></div>`;
  try {
    const [contestantData, resultData] = await Promise.all([
      getJson(`/api/contestants?category=${state.category}`),
      getJson(`/api/results?category=${state.category}`),
    ]);
    state.contestants = contestantData.contestants;
    state.results = resultData.results;
    renderWindowStatus();
    renderContestants();
    renderResults();
  } catch (error) {
    grid.innerHTML = `<div class="loading-card error-card">${escapeHtml(error.message)}</div>`;
  }
}

grid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-candidate]");
  if (!button) return;
  const candidate = state.contestants.find((item) => item.id === button.dataset.candidate);
  if (candidate) openVote(candidate);
});
$("#confirmVote").addEventListener("click", submitVote);
$("#dialogClose").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});
document.querySelectorAll("[data-route]").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    setRoute(link.dataset.route);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});
$("#otherRoute").addEventListener("click", (event) => {
  event.preventDefault();
  setRoute(state.category === "male" ? "female" : "male");
  window.scrollTo({ top: 0, behavior: "smooth" });
});
window.addEventListener("popstate", () => setRoute(window.location.pathname.includes("female") ? "female" : "male", true));

(async function init() {
  try {
    const session = await getJson("/api/session");
    state.votedCategories = session.votedCategories || [];
    state.votingWindow = session.votingWindow || state.votingWindow;
  } catch {
    showToast("Could not establish a protected voting session.", "error");
  }
  renderWindowStatus();
  setRoute(state.category, true);
  window.setInterval(() => {
    if (!document.hidden) refreshResults();
  }, 20000);
})();
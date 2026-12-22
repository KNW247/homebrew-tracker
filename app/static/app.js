(() => {
  "use strict";

  const state = {
    today: "",
    timezone: "",
    maxUploadMb: 15,
    competitions: [],
    entries: [],
    beers: [],
    summary: null,
    metrics: null,
    profile: {},
    view: "competitions",
    calendarMonth: "", // "YYYY-MM"; blank means the month of state.today
    focusCompId: null,
    filters: {
      search: "",
      compStatus: "",
      entryStatus: "",
      award: "",
      sortBy: "deadline_asc",
    },
    editingEntrySheets: [],
    editingJudges: [],
    focusBeerId: null,
    quickUploadEntryId: null,
    previewSheetId: null,
    importedDeadlines: null,
    importRequestId: 0,
  };

  const els = {
    todayMeta: document.getElementById("todayMeta"),
    footerVersion: document.getElementById("footerVersion"),
    reminderBanner: document.getElementById("reminderBanner"),
    statCompsTotal: document.getElementById("statCompsTotal"),
    statCompsDetail: document.getElementById("statCompsDetail"),
    statEntriesTotal: document.getElementById("statEntriesTotal"),
    statEntriesDetail: document.getElementById("statEntriesDetail"),
    statAvgScore: document.getElementById("statAvgScore"),
    statScoreDetail: document.getElementById("statScoreDetail"),
    statAwardsTotal: document.getElementById("statAwardsTotal"),
    statAwardsDetail: document.getElementById("statAwardsDetail"),
    tabCompetitions: document.getElementById("tabCompetitions"),
    tabEntries: document.getElementById("tabEntries"),
    tabBeers: document.getElementById("tabBeers"),
    tabCalendar: document.getElementById("tabCalendar"),
    tabResults: document.getElementById("tabResults"),
    tabMhp: document.getElementById("tabMhp"),
    compEntered: document.getElementById("compEntered"),
    compPaid: document.getElementById("compPaid"),
    compJudging: document.getElementById("compJudging"),
    compJudgingOnly: document.getElementById("compJudgingOnly"),
    compJudgingDays: document.getElementById("compJudgingDays"),
    compJudgingDaysField: document.getElementById("compJudgingDaysField"),
    btnAddJudgingDay: document.getElementById("btnAddJudgingDay"),
    compEntryFee: document.getElementById("compEntryFee"),
    compBottles: document.getElementById("compBottles"),
    compShippingCost: document.getElementById("compShippingCost"),
    entryCategoryPlace: document.getElementById("entryCategoryPlace"),
    entryBosPlace: document.getElementById("entryBosPlace"),
    judgeRows: document.getElementById("judgeRows"),
    btnAddJudge: document.getElementById("btnAddJudge"),
    btnUseJudgeAvg: document.getElementById("btnUseJudgeAvg"),
    judgeAvgLabel: document.getElementById("judgeAvgLabel"),
    beerBatchNumber: document.getElementById("beerBatchNumber"),
    beerBottles: document.getElementById("beerBottles"),
    beerReadyDays: document.getElementById("beerReadyDays"),
    beerPlanHint: document.getElementById("beerPlanHint"),
    profileModal: document.getElementById("profileModal"),
    profileForm: document.getElementById("profileForm"),
    icsUrl: document.getElementById("icsUrl"),
    btnCopyIcs: document.getElementById("btnCopyIcs"),
    restoreFile: document.getElementById("restoreFile"),
    restoreFileName: document.getElementById("restoreFileName"),
    btnRestore: document.getElementById("btnRestore"),
    printModal: document.getElementById("printModal"),
    printModalTitle: document.getElementById("printModalTitle"),
    printBody: document.getElementById("printBody"),
    btnPrintList: document.getElementById("btnPrintList"),
    printPicker: document.getElementById("printPicker"),
    printBack: document.getElementById("printBack"),
    btnPrintBack: document.getElementById("btnPrintBack"),
    filterSearch: document.getElementById("filterSearch"),
    filterCompStatus: document.getElementById("filterCompStatus"),
    filterEntryStatus: document.getElementById("filterEntryStatus"),
    filterAward: document.getElementById("filterAward"),
    sortBy: document.getElementById("sortBy"),
    btnClearFilters: document.getElementById("btnClearFilters"),
    mainContent: document.getElementById("mainContent"),
    compModal: document.getElementById("compModal"),
    compModalTitle: document.getElementById("compModalTitle"),
    compForm: document.getElementById("compForm"),
    compId: document.getElementById("compId"),
    compImportBox: document.getElementById("compImportBox"),
    compImportUrl: document.getElementById("compImportUrl"),
    compImportStatus: document.getElementById("compImportStatus"),
    btnImportComp: document.getElementById("btnImportComp"),
    compName: document.getElementById("compName"),
    compOrganizer: document.getElementById("compOrganizer"),
    compLocation: document.getElementById("compLocation"),
    compWebsite: document.getElementById("compWebsite"),
    compShipDeadline: document.getElementById("compShipDeadline"),
    compJudgingDate: document.getElementById("compJudgingDate"),
    compPrepDays: document.getElementById("compPrepDays"),
    compShipDays: document.getElementById("compShipDays"),
    compDeliveryMethod: document.getElementById("compDeliveryMethod"),
    compManualStatus: document.getElementById("compManualStatus"),
    compNotes: document.getElementById("compNotes"),
    compSchedulePreview: document.getElementById("compSchedulePreview"),
    entryModal: document.getElementById("entryModal"),
    entryModalTitle: document.getElementById("entryModalTitle"),
    entryForm: document.getElementById("entryForm"),
    entryId: document.getElementById("entryId"),
    entryCompetition: document.getElementById("entryCompetition"),
    entryBeer: document.getElementById("entryBeer"),
    entryBeerHint: document.getElementById("entryBeerHint"),
    entryBeerName: document.getElementById("entryBeerName"),
    entryStyle: document.getElementById("entryStyle"),
    entryBeerStatus: document.getElementById("entryBeerStatus"),
    entryCompStatus: document.getElementById("entryCompStatus"),
    entryScore: document.getElementById("entryScore"),
    entryBatchNotes: document.getElementById("entryBatchNotes"),
    entryJudgeNotes: document.getElementById("entryJudgeNotes"),
    entrySheetFiles: document.getElementById("entrySheetFiles"),
    entryExistingSheets: document.getElementById("entryExistingSheets"),
    maxUploadLabel: document.getElementById("maxUploadLabel"),
    previewModal: document.getElementById("previewModal"),
    previewModalTitle: document.getElementById("previewModalTitle"),
    previewModalMeta: document.getElementById("previewModalMeta"),
    previewDownloadLink: document.getElementById("previewDownloadLink"),
    previewDeleteBtn: document.getElementById("previewDeleteBtn"),
    previewBody: document.getElementById("previewBody"),
    backupModal: document.getElementById("backupModal"),
    beerModal: document.getElementById("beerModal"),
    beerModalTitle: document.getElementById("beerModalTitle"),
    beerForm: document.getElementById("beerForm"),
    beerId: document.getElementById("beerId"),
    beerName: document.getElementById("beerName"),
    beerStyle: document.getElementById("beerStyle"),
    beerBatchNotes: document.getElementById("beerBatchNotes"),
    beerStatus: document.getElementById("beerStatus"),
    beerCompChecks: document.getElementById("beerCompChecks"),
    beerEditHint: document.getElementById("beerEditHint"),
    beerDeleteBtn: document.getElementById("beerDeleteBtn"),
    addBeersModal: document.getElementById("addBeersModal"),
    addBeersModalTitle: document.getElementById("addBeersModalTitle"),
    addBeersForm: document.getElementById("addBeersForm"),
    addBeersCompId: document.getElementById("addBeersCompId"),
    addBeersChecks: document.getElementById("addBeersChecks"),
    addBeersNewBtn: document.getElementById("addBeersNewBtn"),
    addBeersAllBtn: document.getElementById("addBeersAllBtn"),
    quickSheetInput: document.getElementById("quickSheetInput"),
    toastContainer: document.getElementById("toastContainer"),
  };

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function safeUrl(url) {
    if (!url) return "";
    try {
      const parsed = new URL(url);
      return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : "";
    } catch {
      return "";
    }
  }

  function formatDate(iso) {
    if (!iso) return "—";
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return iso;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  // Display text for a status; the stored/API value stays the same.
  function statusLabel(status) {
    return status === "Prep Soon" ? "Package Soon" : status;
  }

  function statusBadgeClass(status) {
    const map = {
      "Prep Soon": "badge-prep-soon",
      "Pack & Ship": "badge-pack-ship",
      Shipped: "badge-shipped",
      Judged: "badge-judged",
      Overdue: "badge-overdue",
      Upcoming: "badge-upcoming",
    };
    return map[status] || "badge-upcoming";
  }

  // "Add to Google Calendar" for one judging day: an all-day event, opened prefilled in
  // Google Calendar so the brewer only has to press Save.
  function googleCalendarUrl(comp, day) {
    const start = day.replaceAll("-", "");
    const [y, m, d] = day.split("-").map(Number);
    const end = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10).replaceAll("-", "");
    const details = [`Judging at ${comp.name}`, safeUrl(comp.website_url) || ""].filter(Boolean).join("\n");
    const params = new URLSearchParams({
      action: "TEMPLATE",
      text: `Judging: ${comp.name}`,
      dates: `${start}/${end}`,
      details,
    });
    if (comp.location) params.set("location", comp.location);
    return `https://calendar.google.com/calendar/render?${params}`;
  }

  function judgingBarHtml(comp) {
    if (!comp.judging) return "";
    const days = comp.my_judging_days || [];
    const dayHtml = days.length
      ? days.map((day) => `
          <span class="judging-day">${escapeHtml(formatDate(day))}
            <a class="cal-link" href="${escapeHtml(googleCalendarUrl(comp, day))}" target="_blank" rel="noopener noreferrer"
              title="Opens Google Calendar with this judging day filled in">+ Google Calendar</a></span>`).join("")
      : `<span class="muted-small">No judging days yet. Edit the competition to add them.</span>`;
    return `<div class="judging-bar"><strong>My judging days</strong>${dayHtml}</div>`;
  }

  function formatDeliveryMethod(method) {
    return method === "dropoff" ? "Drop-off" : "Mail";
  }

  function formatCountdown(comp) {
    if (comp.judging_only) {
      const d = comp.days_to_next_judging;
      if (d === null || d === undefined) return "Judged";
      return d === 0 ? "Judging today" : d === 1 ? "Judging tomorrow" : `Judging in ${d} days`;
    }
    if (comp.status === "Judged") return "Judged";
    if (comp.status === "Shipped") {
      return comp.days_to_judging !== null
        ? `Shipped · Judging in ${comp.days_to_judging}d`
        : "Shipped";
    }
    const d = comp.days_remaining;
    if (d < 0) return `${Math.abs(d)}d overdue`;
    if (d === 0) return "Ship due today";
    if (d === 1) return "1 day left to ship";
    return `${d} days left to ship`;
  }

  const PLACES = ["None", "1st", "2nd", "3rd", "HM", "HM 1st", "HM 2nd", "HM 3rd"];
  const MEDALS = ["1st", "2nd", "3rd"];
  const SECTIONS = [
    { key: "aroma", label: "Aroma", max: 12 },
    { key: "appearance", label: "Appearance", max: 3 },
    { key: "flavor", label: "Flavor", max: 20 },
    { key: "mouthfeel", label: "Mouthfeel", max: 5 },
    { key: "overall", label: "Overall", max: 10 },
  ];

  // Wins of one entry: its category place (1st–3rd or HM) and its Best of Show place each
  // count as a win, so a 1st that also took BOS is two wins.
  function entryWins(e) {
    const { cat, bos } = entryPlaces(e);
    return (cat !== "None" ? 1 : 0) + (bos !== "None" ? 1 : 0);
  }

  // Category and Best of Show places of an entry (older data may only have award).
  function entryPlaces(e) {
    if (e.category_place !== undefined || e.bos_place !== undefined) {
      return { cat: e.category_place || "None", bos: e.bos_place || "None" };
    }
    if (e.award === "BOS") return { cat: "1st", bos: "1st" };
    return { cat: e.award || "None", bos: "None" };
  }

  function placeLabel(place) {
    return place === "HM" ? "HM" : place;
  }

  function placeBadges(e) {
    const { cat, bos } = entryPlaces(e);
    const out = [];
    if (bos !== "None") out.push(`<span class="badge badge-award-BOS" title="Best of Show">BOS ${escapeHtml(placeLabel(bos))}</span>`);
    if (cat !== "None") {
      const cls = cat.startsWith("HM") ? "HM" : cat;
      out.push(`<span class="badge badge-award-${escapeHtml(cls)}" title="Category place">${escapeHtml(placeLabel(cat))}</span>`);
    }
    return out.join(" ");
  }

  function entryHasAward(e, filter) {
    const { cat, bos } = entryPlaces(e);
    if (filter === "__ANY__") return cat !== "None" || bos !== "None";
    if (filter === "__MEDAL__") return MEDALS.includes(cat) || MEDALS.includes(bos);
    if (filter === "BOS") return bos !== "None";
    if (filter === "HM") return cat.startsWith("HM");
    if (filter === "None") return cat === "None" && bos === "None";
    return cat === filter;
  }

  function formatMoney(n) {
    if (n === null || n === undefined || n === "") return "—";
    return `$${Number(n).toFixed(2).replace(/\.00$/, "")}`;
  }

  // Costs are hidden behind a spoiler until clicked. Clicking any cost shows them all;
  // clicking one again hides them. Every page load starts hidden.
  function costHtml(text) {
    return `<span class="cost-spoiler" role="button" tabindex="0" title="Cost: click to show or hide costs">${escapeHtml(text)}</span>`;
  }

  function setCostsShown(shown) {
    document.body.classList.toggle("costs-hidden", !shown);
  }

  function numOrNull(value) {
    return value === "" || value === null || value === undefined ? null : Number(value);
  }

  // Run a form's save handler once at a time: a double click or a second Enter
  // while the first request is in flight would otherwise save a duplicate.
  async function runFormOnce(form, handler) {
    if (form.dataset.busy === "1") return;
    form.dataset.busy = "1";
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      await handler();
    } finally {
      delete form.dataset.busy;
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function copyText(text, message) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(message);
    } catch {
      window.prompt("Copy this:", text);
    }
  }

  function showToast(message, isError = false) {
    const el = document.createElement("div");
    el.className = `toast${isError ? " error" : ""}`;
    el.textContent = message;
    els.toastContainer.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 4000);
  }

  async function apiRequest(url, options = {}) {
    const res = await fetch(url, options);
    if (!res.ok) {
      let detail = `Request failed (${res.status})`;
      try {
        const data = await res.json();
        if (data && data.detail) {
          detail = Array.isArray(data.detail)
            ? data.detail.map((d) => d.msg || JSON.stringify(d)).join("; ")
            : String(data.detail);
        }
      } catch {
        // fallback
      }
      throw new Error(detail);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  function openModal(modalEl) {
    modalEl.classList.remove("hidden");
  }

  function closeModal(modalEl) {
    modalEl.classList.add("hidden");
    if (modalEl === els.previewModal) {
      els.previewBody.innerHTML = "";
      state.previewSheetId = null;
    }
  }

  async function loadDashboard() {
    const data = await apiRequest("/api/dashboard");
    state.today = data.today;
    state.timezone = data.timezone;
    state.maxUploadMb = data.max_upload_mb || 15;
    state.competitions = data.competitions || [];
    state.entries = data.entries || [];
    state.beers = data.beers || [];
    state.summary = data.summary || {};
    state.metrics = data.metrics || null;
    state.profile = data.profile || {};
    els.todayMeta.textContent = `· Today: ${formatDate(state.today)} (${state.timezone})`;
    if (data.version) {
      els.footerVersion.textContent = `v${data.version}`;
      els.footerVersion.href = `https://github.com/nicatempleton/homebrew-tracker/releases/tag/v${data.version}`;
    }
    els.maxUploadLabel.textContent = String(state.maxUploadMb);
    renderAll();
  }

  function renderSummary() {
    const s = state.summary;
    if (!s) return;
    const cs = s.comp_status_counts || {};
    els.statCompsTotal.textContent = String(s.total_competitions || 0);
    const compParts = [];
    if (cs["Overdue"]) compParts.push(`${cs["Overdue"]} overdue`);
    if (cs["Pack & Ship"]) compParts.push(`${cs["Pack & Ship"]} pack & ship`);
    if (cs["Prep Soon"]) compParts.push(`${cs["Prep Soon"]} package soon`);
    if (cs["Shipped"]) compParts.push(`${cs["Shipped"]} shipped`);
    if (cs["Judged"]) compParts.push(`${cs["Judged"]} judged`);
    els.statCompsDetail.textContent = compParts.length ? compParts.join(" · ") : "No active competitions";

    els.statEntriesTotal.textContent = String(s.total_entries || 0);
    const es = s.entry_status_counts || {};
    const beerCount = s.total_beers || 0;
    els.statEntriesDetail.textContent = `${beerCount} beer${beerCount === 1 ? "" : "s"} · ${es["Judged"] || 0} judged · ${s.score_sheet_count || 0} score sheets`;

    els.statAvgScore.textContent = s.average_score !== null && s.average_score !== undefined
      ? `${Number(s.average_score).toFixed(1)} / 50`
      : "—";
    els.statScoreDetail.textContent = s.scored_entries
      ? `${s.scored_entries} scored · Best: ${Number(s.highest_score).toFixed(1)}`
      : "No scored entries yet";

    els.statAwardsTotal.textContent = String(state.entries.reduce((n, e) => n + entryWins(e), 0));
    const aw = s.award_counts || {};
    const awParts = [];
    for (const key of ["BOS", "1st", "2nd", "3rd", "HM"]) {
      if (aw[key]) awParts.push(`${aw[key]} ${key}`);
    }
    els.statAwardsDetail.textContent = awParts.length ? awParts.join(" · ") : "No awards recorded";
  }

  // Days within which a brew-by date shows as a reminder.
  const BREW_SOON_DAYS = 14;

  function renderReminders() {
    const openComps = state.competitions.filter((c) => !c.archived);
    const urgent = openComps.filter(
      (c) => ["Overdue", "Pack & Ship", "Prep Soon"].includes(c.status) && !c.needs_followup
    );
    const followups = openComps.filter((c) => c.needs_followup);
    const unpaid = openComps.filter(
      (c) => c.entered && !c.paid && !["Shipped", "Judged"].includes(c.status) && !c.needs_followup
    );
    const brew = state.beers.filter(
      (b) => b.status === "Planned" && b.brew_by && b.days_to_brew_by !== null && b.days_to_brew_by <= BREW_SOON_DAYS
    );
    const short = state.beers.filter((b) => b.bottles_short);
    if (!urgent.length && !followups.length && !unpaid.length && !brew.length && !short.length) {
      els.reminderBanner.classList.add("hidden");
      els.reminderBanner.innerHTML = "";
      return;
    }
    const chips = [
      ...urgent.map(
        (c) => `
          <button class="reminder-chip" type="button" data-filter-status="${escapeHtml(c.status)}">
            <span class="badge ${statusBadgeClass(c.status)}">${escapeHtml(statusLabel(c.status))}</span>
            <span>${escapeHtml(c.name)}</span>
            <span class="muted-small">(${escapeHtml(formatCountdown(c))})</span>
          </button>`
      ),
      ...brew.map((b) => {
        const d = b.days_to_brew_by;
        const when = d < 0 ? `${Math.abs(d)}d late` : d === 0 ? "today" : `in ${d}d`;
        return `
          <button class="reminder-chip" type="button" data-focus-beer="${b.id}">
            <span class="badge ${d < 0 ? "badge-overdue" : "badge-pack-ship"}">${d < 0 ? "Brew Late" : "Brew By"}</span>
            <span>${escapeHtml(b.name)}</span>
            <span class="muted-small">(${escapeHtml(formatDate(b.brew_by))}, ${when})</span>
          </button>`;
      }),
      ...short.map(
        (b) => `
          <button class="reminder-chip" type="button" data-focus-beer="${b.id}">
            <span class="badge badge-overdue">Bottles Short</span>
            <span>${escapeHtml(b.name)}</span>
            <span class="muted-small">(${b.bottles_left} in stock, ${b.bottles_reserved} reserved)</span>
          </button>`
      ),
      ...unpaid.map(
        (c) => `
          <button class="reminder-chip" type="button" data-focus-comp="${c.id}">
            <span class="badge badge-pack-ship">Not Paid</span>
            <span>${escapeHtml(c.name)}</span>
            ${c.fees_total !== null ? `<span class="muted-small">(${costHtml(formatMoney(c.fees_total))})</span>` : ""}
          </button>`
      ),
    ];
    const followupHtml = followups.length
      ? `<div class="followup-list">
          <div><strong>Past judging, never marked shipped.</strong> <span class="muted-small">Did you send these? If you didn't enter one, delete it.</span></div>
          ${followups
            .map(
              (c) => `
            <div class="followup-row">
              <span>${escapeHtml(c.name)} <span class="muted-small">· judged ${escapeHtml(formatDate(c.judging_date || c.shipping_deadline))}</span></span>
              <span class="row-actions">
                <button class="btn btn-ghost btn-sm" type="button" data-followup="shipped" data-comp-id="${c.id}">Mark Shipped</button>
                <button class="btn btn-secondary btn-sm" type="button" data-followup="judged" data-comp-id="${c.id}">Mark Judged</button>
                <button class="btn btn-danger btn-sm" type="button" data-followup="delete" data-comp-id="${c.id}">Delete</button>
              </span>
            </div>`
            )
            .join("")}
        </div>`
      : "";
    els.reminderBanner.classList.remove("hidden");
    els.reminderBanner.innerHTML = `
      ${chips.length ? `<div><strong>Action Reminders</strong></div><div class="reminder-items">${chips.join("")}</div>` : ""}
      ${followupHtml}
    `;
  }

  function entryMatchesFilters(entry, compMap) {
    const f = state.filters;
    const comp = compMap.get(entry.competition_id);

    if (f.compStatus && (!comp || comp.status !== f.compStatus)) return false;
    if (f.entryStatus && entry.entry_status !== f.entryStatus) return false;
    if (f.award && !entryHasAward(entry, f.award)) return false;

    if (f.search) {
      const q = f.search.toLowerCase();
      const hay = [
        entry.beer_name,
        entry.bjcp_style,
        entry.batch_notes,
        entry.judge_notes,
        entry.competition_name,
        comp ? comp.location : "",
        comp ? comp.organizer : "",
        comp ? formatDeliveryMethod(comp.delivery_method) : "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function compMatchesFilters(comp, filteredEntriesForComp) {
    const f = state.filters;
    if (f.compStatus && comp.status !== f.compStatus) return false;

    const hasEntryFilters = Boolean(f.entryStatus || f.award);
    if (hasEntryFilters && filteredEntriesForComp.length === 0) return false;

    if (f.search) {
      const q = f.search.toLowerCase();
      const compHay = [
        comp.name,
        comp.organizer,
        comp.location,
        comp.notes,
        formatDeliveryMethod(comp.delivery_method),
      ].join(" ").toLowerCase();
      if (!compHay.includes(q) && filteredEntriesForComp.length === 0) return false;
    }
    return true;
  }

  function sortCompetitions(list) {
    const mode = state.filters.sortBy;
    return [...list].sort((a, b) => {
      if (mode === "deadline_desc") return b.shipping_deadline.localeCompare(a.shipping_deadline);
      if (mode === "score_desc") return (b.avg_score ?? -1) - (a.avg_score ?? -1);
      if (mode === "name_asc") return a.name.localeCompare(b.name);
      return a.shipping_deadline.localeCompare(b.shipping_deadline);
    });
  }

  function sortEntries(list) {
    const mode = state.filters.sortBy;
    return [...list].sort((a, b) => {
      if (mode === "deadline_desc") {
        return (b.competition_shipping_deadline || "").localeCompare(a.competition_shipping_deadline || "");
      }
      if (mode === "score_desc") return (b.score ?? -1) - (a.score ?? -1);
      if (mode === "name_asc") return a.beer_name.localeCompare(b.beer_name);
      return (a.competition_shipping_deadline || "").localeCompare(b.competition_shipping_deadline || "");
    });
  }

  function renderScoreSheetChips(entry) {
    // The chip says "Sheet" (numbered when there are several); the file name is in the hover text.
    const sheets = entry.score_sheets || [];
    const chips = sheets
      .map(
        (s, i) => `
        <span class="sheet-chip" title="${escapeHtml(s.original_filename)} (${formatBytes(s.size_bytes)})">
          <button type="button" data-action="preview-sheet" data-sheet-id="${s.id}">📄 Sheet${sheets.length > 1 ? ` ${i + 1}` : ""}</button>
          <a href="${escapeHtml(s.download_url)}" download title="Download">⬇</a>
          <button type="button" data-action="delete-sheet" data-sheet-id="${s.id}" title="Delete score sheet">×</button>
        </span>`
      )
      .join("");
    return `
      <div class="sheet-chips">
        ${chips}
        <button class="btn btn-ghost btn-sm" type="button" data-action="quick-upload" data-entry-id="${entry.id}">+ Sheet</button>
      </div>
    `;
  }

  function renderEntryRow(entry, includeCompetition = false) {
    const awardBadge = placeBadges(entry) || `<span class="muted-small">—</span>`;
    let scoreText =
      entry.score !== null && entry.score !== undefined ? `${Number(entry.score).toFixed(1)} / 50` : "—";
    const judges = (entry.judge_scores || []).filter((j) => j.total !== null);
    if (judges.length) {
      scoreText += `<div class="muted-small" title="${escapeHtml(judges.map((j) => `${j.judge_name || "Judge"}: ${j.total}`).join(", "))}">${judges.length} judge sheet${judges.length === 1 ? "" : "s"} · avg ${Number(entry.judge_avg).toFixed(1)}</div>`;
    }
    const lateFlag = entry.beer_brew_late && !["Shipped", "Judged"].includes(entry.entry_status)
      ? ` <span class="badge badge-overdue" title="Brew-by date ${escapeHtml(formatDate(entry.beer_brew_by))} has passed">Brew Late</span>`
      : "";
    const notesPreview = entry.judge_notes
      ? `<div class="muted-small">${escapeHtml(entry.judge_notes.slice(0, 90))}${entry.judge_notes.length > 90 ? "…" : ""}</div>`
      : "";
    const batchPreview = entry.batch_notes
      ? `<div class="muted-small">${escapeHtml(entry.batch_notes.slice(0, 70))}${entry.batch_notes.length > 70 ? "…" : ""}</div>`
      : "";

    return `
      <tr>
        ${
          includeCompetition
            ? `<td>
                 <strong>${escapeHtml(entry.competition_name)}</strong>
                 <div class="muted-small">${escapeHtml(formatDate(entry.competition_shipping_deadline))}</div>
               </td>`
            : ""
        }
        <td>
          <div class="beer-name">${escapeHtml(entry.beer_name)}</div>
          ${batchPreview}
        </td>
        <td>${escapeHtml(entry.bjcp_style) || '<span class="muted-small">—</span>'}</td>
        <td><span class="badge badge-upcoming">${escapeHtml(entry.entry_status)}</span>${lateFlag}</td>
        <td class="score-cell">${scoreText}${notesPreview}</td>
        <td>${awardBadge}</td>
        <td>${renderScoreSheetChips(entry)}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-action="edit-entry" data-entry-id="${entry.id}">Edit</button>
            <button class="btn btn-danger btn-sm" type="button" data-action="delete-entry" data-entry-id="${entry.id}">Del</button>
          </div>
        </td>
      </tr>
    `;
  }

  function renderCompetitionsView(compMap) {
    const entriesByComp = new Map();
    for (const entry of state.entries) {
      if (!entryMatchesFilters(entry, compMap)) continue;
      if (!entriesByComp.has(entry.competition_id)) entriesByComp.set(entry.competition_id, []);
      entriesByComp.get(entry.competition_id).push(entry);
    }

    const archivedCount = state.competitions.filter((c) => c.archived).length;
    const listedComps = state.competitions.filter((c) => showArchivedComps || !c.archived);
    const filteredComps = sortCompetitions(
      listedComps.filter((c) => compMatchesFilters(c, entriesByComp.get(c.id) || []))
    );
    const archivedToggle = `
      <label class="archived-toggle muted-small">
        <input type="checkbox" data-action="toggle-show-archived-comps" ${showArchivedComps ? "checked" : ""} />
        Show archived (${archivedCount})
      </label>`;

    if (!filteredComps.length) {
      const onlyArchived = state.competitions.length && !listedComps.length;
      els.mainContent.innerHTML = `
        <div class="empty-state">
          <h3>${onlyArchived ? "All your competitions are archived" : "No competitions match your view"}</h3>
          <p>${onlyArchived ? "Tick Show archived to see them, or add a new one." : "Add a new homebrew competition or clear active filters."}</p>
          <button class="btn btn-primary" type="button" id="emptyAddCompBtn">+ Add Competition</button>
          ${archivedCount ? `<div>${archivedToggle}</div>` : ""}
        </div>
      `;
      const btn = document.getElementById("emptyAddCompBtn");
      if (btn) btn.addEventListener("click", () => openCompetitionModal());
      return;
    }

    const listBar = `
      <div class="beers-list-bar">
        <span class="muted-small">${filteredComps.length} competition${filteredComps.length === 1 ? "" : "s"}</span>
        ${archivedToggle}
      </div>`;
    const cardHtml = (comp) => {
        const compEntries = entriesByComp.get(comp.id) || [];
        const link = safeUrl(comp.website_url);
        const avgLabel = comp.avg_score !== null ? `Avg ${Number(comp.avg_score).toFixed(1)}/50` : "";
        const metaItems = [
          comp.organizer ? `<span>Org: ${escapeHtml(comp.organizer)}</span>` : "",
          comp.location ? `<span>Location: ${escapeHtml(comp.location)}</span>` : "",
          link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Website ↗</a>` : "",
          avgLabel ? `<span>${escapeHtml(avgLabel)}</span>` : "",
        ]
          .filter(Boolean)
          .join("");

        const menuItem = (action, label, extra = "", cls = "") =>
          `<button class="menu-item${cls}" type="button" role="menuitem" data-action="${action}" data-comp-id="${comp.id}"${extra}>${label}</button>`;
        const statusItems = [
          comp.manual_status !== "shipped" && comp.status !== "Shipped" && comp.status !== "Judged"
            ? menuItem("set-comp-status", "Mark Shipped", ' data-status="shipped"')
            : "",
          comp.manual_status !== "judged" && comp.status !== "Judged"
            ? menuItem("set-comp-status", "Mark Judged", ' data-status="judged"')
            : "",
          comp.manual_status !== "auto"
            ? menuItem("set-comp-status", "Auto Status", ' data-status="auto"', "")
            : "",
        ].join("");
        const compMenu = `
          <div class="menu-wrap">
            <button class="btn btn-ghost btn-sm menu-btn" type="button" data-action="toggle-menu" aria-haspopup="menu"
              aria-expanded="false" title="More actions">More ▾</button>
            <div class="menu hidden" role="menu">
              ${statusItems ? `<div class="menu-label">Status</div>${statusItems}<div class="menu-sep"></div>` : ""}
              <div class="menu-label">Print</div>
              ${menuItem("print-list", "Bottling list", ' data-list="bottling"')}
              ${menuItem("print-list", "Packing list", ' data-list="packing"')}
              <div class="menu-sep"></div>
              ${comp.archived
                ? menuItem("unarchive-comp", "Unarchive")
                : menuItem("archive-comp", "Archive")}
              ${comp.entry_count ? menuItem("remove-all-entries", "Remove All Beers") : ""}
              ${menuItem("delete-comp", "Delete Competition", "", " menu-item-danger")}
            </div>
          </div>`;

        const entriesHtml = compEntries.length
          ? `
            <div class="entries-table-wrap">
              <table class="entries-table">
                <thead>
                  <tr>
                    <th>Beer</th>
                    <th>BJCP Style</th>
                    <th>Status</th>
                    <th>Score / Notes</th>
                    <th>Award</th>
                    <th>Score Sheets</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${compEntries.map((e) => renderEntryRow(e, false)).join("")}
                </tbody>
              </table>
            </div>`
          : `
            <div class="empty-inline">
              <span>No matching entries yet for this competition.</span>
              <button class="btn btn-secondary btn-sm" type="button" data-action="add-beers-for-comp" data-comp-id="${comp.id}">+ Add Beers</button>
            </div>`;

        const flagBtn = (flag, label) => `
          <button class="flag-toggle${comp[flag] ? " is-on" : ""}" type="button" data-action="toggle-flag" data-flag="${flag}"
            data-comp-id="${comp.id}" aria-pressed="${comp[flag] ? "true" : "false"}"
            title="${comp[flag] ? `Marked ${label}. Click to clear.` : `Click to mark ${label}.`}">${comp[flag] ? "✓" : "○"} ${label}</button>`;
        // Each piece is HTML: money amounts go behind the cost spoiler.
        const costBits = [];
        if (comp.entry_fee !== null && comp.entry_fee !== undefined) {
          costBits.push(`Fee ${costHtml(formatMoney(comp.entry_fee))}/entry${comp.entry_count ? ` · ${costHtml(formatMoney(comp.fees_total))} total` : ""}`);
        }
        if (comp.bottles_per_entry !== null && comp.bottles_per_entry !== undefined) {
          costBits.push(escapeHtml(`${comp.bottles_per_entry} bottle${comp.bottles_per_entry === 1 ? "" : "s"}/entry${comp.entry_count ? ` · ${comp.bottles_total} total` : ""}`));
        }
        if (comp.shipping_cost !== null && comp.shipping_cost !== undefined) {
          costBits.push(`Shipping ${costHtml(formatMoney(comp.shipping_cost))}`);
        }
        const deliveryLabel = formatDeliveryMethod(comp.delivery_method);
        const collapsed = isCompCollapsed(comp.id);
        const isDropoff = comp.delivery_method === "dropoff";
        return `
          <article class="comp-card${collapsed ? " comp-card-collapsed" : ""}${comp.archived ? " comp-card-archived" : ""}" id="comp-${comp.id}">
            <div class="comp-header">
              <div>
                <div class="comp-title-row">
                  <button class="btn btn-ghost btn-sm comp-toggle" type="button" data-action="toggle-comp" data-comp-id="${comp.id}"
                    aria-expanded="${collapsed ? "false" : "true"}" title="${collapsed ? "Maximize: show the beer entries" : "Minimize: hide the beer entries"}">${collapsed ? "+" : "\u2212"}</button>
                  <h2 class="comp-title">${escapeHtml(comp.name)}</h2>
                  <span class="badge ${statusBadgeClass(comp.status)}">${escapeHtml(statusLabel(comp.status))}</span>
                  ${comp.judging ? `<span class="badge badge-judging">${comp.judging_only ? "Judging only" : "Judging"}</span>` : ""}
                  ${comp.judging_only ? "" : `<span class="badge badge-upcoming">${escapeHtml(deliveryLabel)}</span>`}
                  ${comp.archived ? `<span class="badge badge-archived" title="${escapeHtml(COMP_ARCHIVE_REASONS[comp.archive_reason] || "Archived")}">Archived</span>` : ""}
                  <span class="muted-small">${escapeHtml(formatCountdown(comp))}</span>
                </div>
                ${comp.judging_only ? "" : `<div class="comp-flags">${flagBtn("entered", "Entered")}${flagBtn("paid", "Paid")}
                  ${costBits.length ? `<span class="muted-small">${costBits.join(" · ")}</span>` : ""}
                </div>`}
                ${metaItems ? `<div class="comp-meta">${metaItems}</div>` : ""}
              </div>
              <div class="comp-actions">
                ${comp.judging_only ? "" : `<button class="btn btn-secondary btn-sm" type="button" data-action="add-beers-for-comp" data-comp-id="${comp.id}">+ Add Beers</button>`}
                <button class="btn btn-ghost btn-sm" type="button" data-action="edit-comp" data-comp-id="${comp.id}">Edit</button>
                ${compMenu}
              </div>
            </div>
            ${judgingBarHtml(comp)}
            ${comp.judging_only ? "" : `<div class="comp-dates-bar">
              <div class="date-pill">
                <strong>Package/Bottle (${comp.prep_lead_days}d lead)</strong>
                <span>${escapeHtml(formatDate(comp.prep_date))}</span>
              </div>
              <div class="date-pill">
                <strong>${isDropoff ? "Target Drop-off" : "Pack &amp; Ship"} (${comp.ship_lead_days}d lead)</strong>
                <span>${escapeHtml(formatDate(comp.target_ship_date))}</span>
              </div>
              <div class="date-pill">
                <strong>${isDropoff ? "Drop-off Deadline" : "Shipping Deadline"}</strong>
                <span>${escapeHtml(formatDate(comp.shipping_deadline))}</span>
              </div>
              <div class="date-pill">
                <strong>Judging Date</strong>
                <span>${escapeHtml(formatDate(comp.judging_date))}</span>
              </div>
            </div>`}
            ${
              comp.needs_followup
                ? `<div class="comp-followup">Judging has passed and this was never marked shipped. Did you send it?
                    <button class="btn btn-ghost btn-sm" type="button" data-action="set-comp-status" data-comp-id="${comp.id}" data-status="shipped">Mark Shipped</button>
                    <button class="btn btn-secondary btn-sm" type="button" data-action="set-comp-status" data-comp-id="${comp.id}" data-status="judged">Mark Judged</button>
                    <span class="muted-small">Not entered? Delete it.</span></div>`
                : ""
            }
            ${comp.notes ? `<div class="comp-notes">${escapeHtml(comp.notes)}</div>` : ""}
            ${comp.judging_only && !compEntries.length ? "" : `<div class="comp-entries">${entriesHtml}</div>`}
          </article>
        `;
    };

    // Open competitions first, then archived ones under a heading for each year, newest first.
    const openComps = filteredComps.filter((c) => !c.archived);
    const byYear = new Map();
    for (const comp of filteredComps.filter((c) => c.archived)) {
      const year = compYear(comp);
      if (!byYear.has(year)) byYear.set(year, []);
      byYear.get(year).push(comp);
    }
    const yearSections = [...byYear.keys()].sort((a, b) => b.localeCompare(a)).map((year) => {
      const comps = byYear.get(year);
      const open = !collapsedArchiveYears.has(year);
      const entries = comps.reduce((n, c) => n + (c.entry_count || 0), 0);
      const compIds = new Set(comps.map((c) => c.id));
      const wins = state.entries.filter((e) => compIds.has(e.competition_id)).reduce((n, e) => n + entryWins(e), 0);
      return `
        <section class="archive-year">
          <button class="archive-year-head" type="button" data-action="toggle-archive-year" data-year="${escapeHtml(year)}"
            aria-expanded="${open ? "true" : "false"}">
            <span class="caret">${open ? "\u25BE" : "\u25B8"}</span>
            <span class="archive-year-title">${escapeHtml(year)}</span>
            <span class="muted-small">Archived · ${comps.length} competition${comps.length === 1 ? "" : "s"} · ${entries} entr${entries === 1 ? "y" : "ies"} · ${wins} medal${wins === 1 ? "" : "s"}</span>
          </button>
          ${open ? comps.map(cardHtml).join("") : ""}
        </section>`;
    });
    els.mainContent.innerHTML = (archivedCount ? listBar : "") + openComps.map(cardHtml).join("") + yearSections.join("");
  }

  // The year an archived competition is filed under: its judging date, else its shipping deadline.
  function compYear(comp) {
    return String(comp.judging_date || comp.shipping_deadline || "").slice(0, 4) || "Undated";
  }

  function renderEntriesView(compMap) {
    const filtered = sortEntries(state.entries.filter((e) => entryMatchesFilters(e, compMap)));
    if (!filtered.length) {
      els.mainContent.innerHTML = `
        <div class="empty-state">
          <h3>No entries match your filters</h3>
          <p>Add a beer entry linked to a competition or adjust filters.</p>
        </div>
      `;
      return;
    }

    els.mainContent.innerHTML = `
      <div class="comp-card">
        <div class="entries-table-wrap">
          <table class="entries-table">
            <thead>
              <tr>
                <th>Competition</th>
                <th>Beer</th>
                <th>BJCP Style</th>
                <th>Status</th>
                <th>Score / Notes</th>
                <th>Award</th>
                <th>Score Sheets</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((e) => renderEntryRow(e, true)).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function beerMatchesFilters(beer) {
    const f = state.filters;
    const entries = beer.entries || [];
    if (f.compStatus && !entries.some((e) => e.competition_status === f.compStatus)) return false;
    if (f.entryStatus && !entries.some((e) => e.entry_status === f.entryStatus)) return false;
    if (f.award && !entries.some((e) => entryHasAward(e, f.award))) return false;
    if (f.search) {
      const hay = [beer.name, beer.bjcp_style, beer.batch_notes, beer.batch_number,
        ...entries.map((e) => e.competition_name)]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(f.search.toLowerCase())) return false;
    }
    return true;
  }

  function sortBeers(list) {
    const mode = state.filters.sortBy;
    const nextDeadline = (b) => (b.entries && b.entries.length ? b.entries[0].shipping_deadline : "9999");
    return [...list].sort((a, b) => {
      if (mode === "name_asc") return a.name.localeCompare(b.name);
      if (mode === "score_desc") return (b.best_score ?? -1) - (a.best_score ?? -1);
      if (mode === "deadline_desc") return nextDeadline(b).localeCompare(nextDeadline(a));
      return nextDeadline(a).localeCompare(nextDeadline(b));
    });
  }

  function renderBeerCompChip(e) {
    const bits = [escapeHtml(e.entry_status)];
    if (e.score !== null && e.score !== undefined) bits.push(`${Number(e.score).toFixed(1)}`);
    const { cat, bos } = entryPlaces(e);
    if (cat !== "None") bits.push(escapeHtml(cat));
    if (bos !== "None") bits.push(`BOS ${escapeHtml(bos)}`);
    return `
      <button class="beer-comp-chip" type="button" data-action="edit-entry" data-entry-id="${e.entry_id}" title="Edit this entry">
        <strong>${escapeHtml(e.competition_name)}</strong>
        <span class="muted-small">${bits.join(" · ")}</span>
      </button>`;
  }

  // Beers tab: archived beers and batch groups, remembered in this browser between visits.
  const SHOW_ARCHIVED_KEY = "hb_show_archived";
  const EXPANDED_GROUPS_KEY = "hb_expanded_beers";
  function loadStored(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return value === null ? fallback : value;
    } catch (err) {
      return fallback;
    }
  }
  function saveStored(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      // Storage may be unavailable (private mode); the setting still works for this visit.
    }
  }
  let showArchived = loadStored(SHOW_ARCHIVED_KEY, false) === true;
  // Competitions tab: archived competitions, shown or hidden the same way.
  const SHOW_ARCHIVED_COMPS_KEY = "hb_show_archived_comps";
  let showArchivedComps = loadStored(SHOW_ARCHIVED_COMPS_KEY, false) === true;
  // Years of archived competitions folded shut, remembered in this browser.
  const COLLAPSED_ARCHIVE_YEARS_KEY = "hb_collapsed_archive_years";
  const collapsedArchiveYears = new Set((() => {
    const v = loadStored(COLLAPSED_ARCHIVE_YEARS_KEY, []);
    return Array.isArray(v) ? v.map(String) : [];
  })());
  const COMP_ARCHIVE_REASONS = {
    manual: "Archived by hand",
    results: "Archived: every beer has a result, and judging was 14+ days ago",
  };

  // Competitions a picker offers: not archived, plus any the form already uses.
  function pickableComps(...keepIds) {
    const keep = new Set(keepIds.filter((id) => id !== null && id !== undefined).map(Number));
    return state.competitions.filter((c) => !c.judging_only && (!c.archived || keep.has(c.id)));
  }
  const expandedGroups = new Set((() => {
    const v = loadStored(EXPANDED_GROUPS_KEY, []);
    return Array.isArray(v) ? v.map(String) : [];
  })());

  // Batches of the same beer share its name (case and extra spaces ignored), as in the
  // batch comparison on the Results tab.
  function beerGroupKey(beer) {
    return (beer.name || "").trim().split(/\s+/).join(" ").toLowerCase();
  }

  // Beers a picker offers: not archived, plus any beer the form already uses.
  function pickableBeers(keepId = null) {
    return state.beers.filter((b) => !b.archived || (keepId !== null && b.id === keepId));
  }

  const ARCHIVE_REASONS = {
    manual: "Archived by hand",
    judged: "Archived: all its competitions are judged",
    bottles: "Archived: its bottles are gone",
  };

  function beerPlanCell(beer) {
    const plan = [];
    if (beer.brew_by && beer.status === "Planned") {
      plan.push(beer.brew_late
        ? `<span class="badge badge-overdue">Brew Late</span> <span class="muted-small">by ${escapeHtml(formatDate(beer.brew_by))}</span>`
        : `<span class="muted-small">Brew by ${escapeHtml(formatDate(beer.brew_by))}</span>`);
    }
    if (beer.bottles_left !== null && beer.bottles_left !== undefined) {
      plan.push(`<span class="inv-line"><span title="Packaged, less bottles already sent">${beer.bottles_left} in stock</span>
        · <span title="Needed by competitions it's entered in, not sent yet">${beer.bottles_reserved} reserved</span>
        · <strong class="${beer.bottles_short ? "text-danger" : ""}" title="In stock and not reserved">${beer.bottles_free} free</strong></span>`);
    } else if (beer.status === "Packaged") {
      plan.push(`<span class="muted-small">Set the bottle count${beer.bottles_reserved ? ` · ${beer.bottles_reserved} reserved` : ""}</span>`);
    } else if (beer.bottles_reserved) {
      plan.push(`<span class="muted-small">${beer.bottles_reserved} bottles reserved</span>`);
    }
    return plan.length ? plan.map((x) => `<div>${x}</div>`).join("") : '<span class="muted-small">—</span>';
  }

  function formatBest(score) {
    return score !== null && score !== undefined ? `${Number(score).toFixed(1)} / 50` : "—";
  }

  function renderBeerRow(beer, groupKey = null, hidden = false) {
    const batch = beer.batch_notes
      ? `<div class="muted-small">${escapeHtml(beer.batch_notes.slice(0, 70))}${beer.batch_notes.length > 70 ? "…" : ""}</div>`
      : "";
    const comps = (beer.entries || []).length
      ? `<div class="beer-comps">${beer.entries.map(renderBeerCompChip).join("")}</div>`
      : `<span class="muted-small">Not entered yet</span>`;
    const ids = beer.batch_number ? `Batch #${escapeHtml(beer.batch_number)}` : "";
    // In a group the name is on the group row, so a batch row leads with its batch number.
    const title = groupKey !== null
      ? `${ids || escapeHtml(beer.name)}`
      : escapeHtml(beer.name);
    const archivedBadge = beer.archived
      ? ` <span class="badge badge-archived" title="${escapeHtml(ARCHIVE_REASONS[beer.archive_reason] || "Archived")}">Archived</span>`
      : "";
    const archiveBtn = beer.archived
      ? `<button class="btn btn-ghost btn-sm" type="button" data-action="unarchive-beer" data-beer-id="${beer.id}" title="Show this beer on the Beers tab and in the beer pickers again">Unarchive</button>`
      : `<button class="btn btn-ghost btn-sm" type="button" data-action="archive-beer" data-beer-id="${beer.id}" title="Hide this beer from the Beers tab and the beer pickers. Its results stay.">Archive</button>`;
    const classes = [groupKey !== null ? "beer-batch-row" : "", beer.archived ? "is-archived" : "", hidden ? "hidden" : ""]
      .filter(Boolean).join(" ");
    return `
      <tr id="beer-${beer.id}" class="${classes}"${groupKey !== null ? ` data-group="${escapeHtml(groupKey)}"` : ""}>
        <td><div class="beer-name">${title} <span class="badge badge-upcoming">${escapeHtml(beer.status || "Planned")}</span>${archivedBadge}</div>${groupKey === null && ids ? `<div class="muted-small">${ids}</div>` : ""}${batch}</td>
        <td>${escapeHtml(beer.bjcp_style) || '<span class="muted-small">—</span>'}</td>
        <td>${comps}</td>
        <td>${beerPlanCell(beer)}</td>
        <td class="score-cell">${formatBest(beer.best_score)}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-action="edit-beer" data-beer-id="${beer.id}">Edit / Enter</button>
            ${archiveBtn}
          </div>
        </td>
      </tr>`;
  }

  function renderBeerGroupRow(key, batches, hiddenCount, expanded) {
    const name = batches[0].name;
    const styles = [...new Set(batches.map((b) => b.bjcp_style).filter(Boolean))];
    const entries = batches.reduce((n, b) => n + (b.entries || []).length, 0);
    const wins = batches.reduce((n, b) => n + (b.entries || []).reduce((m, e) => m + entryWins(e), 0), 0);
    const scores = batches.map((b) => b.best_score).filter((s) => s !== null && s !== undefined);
    const counted = batches.filter((b) => b.bottles_left !== null && b.bottles_left !== undefined);
    const bottles = counted.length
      ? `<span class="inv-line">${counted.reduce((n, b) => n + b.bottles_left, 0)} in stock · <strong>${counted.reduce((n, b) => n + b.bottles_free, 0)} free</strong></span>`
      : '<span class="muted-small">—</span>';
    const late = batches.some((b) => b.brew_late) ? ' <span class="badge badge-overdue">Brew Late</span>' : "";
    const count = `${batches.length} batch${batches.length === 1 ? "" : "es"}${hiddenCount ? ` <span class="muted-small">(+${hiddenCount} archived)</span>` : ""}`;
    return `
      <tr class="beer-group-row" data-action="toggle-beer-group" data-group="${escapeHtml(key)}">
        <td>
          <button class="beer-group-toggle" type="button" aria-expanded="${expanded}" title="${expanded ? "Hide" : "Show"} its batches">
            <span class="caret" aria-hidden="true">${expanded ? "▾" : "▸"}</span>
            <span class="beer-name">${escapeHtml(name)}</span>
          </button>
          <div class="muted-small">${count}${late}</div>
        </td>
        <td>${styles.length ? styles.map(escapeHtml).join(", ") : '<span class="muted-small">—</span>'}</td>
        <td><span class="muted-small">${entries ? `${entries} entr${entries === 1 ? "y" : "ies"}${wins ? ` · ${wins} medal${wins === 1 ? "" : "s"}` : ""}` : "Not entered yet"}</span></td>
        <td>${bottles}</td>
        <td class="score-cell">${formatBest(scores.length ? Math.max(...scores) : null)}</td>
        <td></td>
      </tr>`;
  }

  function toggleBeerGroup(key) {
    const open = !expandedGroups.has(key);
    if (open) expandedGroups.add(key);
    else expandedGroups.delete(key);
    saveStored(EXPANDED_GROUPS_KEY, [...expandedGroups]);
    renderAll();
  }

  function renderBeersView() {
    const archivedCount = state.beers.filter((b) => b.archived).length;
    const listed = state.beers.filter((b) => showArchived || !b.archived);
    const filtered = sortBeers(listed.filter(beerMatchesFilters));
    const archivedToggle = `
      <label class="archived-toggle muted-small">
        <input type="checkbox" data-action="toggle-show-archived" ${showArchived ? "checked" : ""} />
        Show archived (${archivedCount})
      </label>`;
    if (!filtered.length) {
      const onlyArchived = state.beers.length && !listed.length;
      els.mainContent.innerHTML = `
        <div class="empty-state">
          <h3>${!state.beers.length ? "No beers yet" : onlyArchived ? "All your beers are archived" : "No beers match your filters"}</h3>
          <p>${onlyArchived ? "Tick Show archived to see them." : "Add a beer once, then enter it in as many competitions as you like."}</p>
          <button class="btn btn-primary" type="button" data-action="add-beer">+ Add Beer</button>
          ${archivedCount ? `<div>${archivedToggle}</div>` : ""}
        </div>
      `;
      return;
    }
    const counted = state.beers.filter((b) => b.bottles_left !== null && b.bottles_left !== undefined);
    const sum = (key) => counted.reduce((a, b) => a + (b[key] || 0), 0);
    const notCounted = state.beers.filter((b) => b.status === "Packaged" && (b.bottles_left === null || b.bottles_left === undefined)).length;
    const inventory = `
      <div class="inventory-bar">
        <div class="inv-tile"><span class="stat-label">Bottles in stock</span><strong>${sum("bottles_left")}</strong></div>
        <div class="inv-tile"><span class="stat-label">Reserved for competitions</span><strong>${sum("bottles_reserved")}</strong></div>
        <div class="inv-tile"><span class="stat-label">Free to enter</span><strong class="${sum("bottles_free") < 0 ? "text-danger" : ""}">${sum("bottles_free")}</strong></div>
        <span class="muted-small inv-note">${counted.length} beer${counted.length === 1 ? "" : "s"} with a bottle count${notCounted ? ` · ${notCounted} packaged without one` : ""}. A beer's bottles are reserved once it's entered in a competition and leave stock when it ships.</span>
        <button class="btn btn-secondary btn-sm" type="button" data-action="print-all-lists">Print Lists…</button>
        <button class="btn btn-danger btn-sm" type="button" data-action="delete-all-beers">Delete All Beers</button>
      </div>`;

    // One row per beer name. A name brewed in two or more batches gets a group row that
    // opens to show each batch; the group sits where its first batch sorts.
    const groups = new Map();
    for (const beer of filtered) {
      const key = beerGroupKey(beer);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(beer);
    }
    // Batches of each name, before filters, and how many of them are archived and hidden.
    const listedCount = new Map();
    for (const beer of listed) {
      const key = beerGroupKey(beer);
      listedCount.set(key, (listedCount.get(key) || 0) + 1);
    }
    const archivedHidden = new Map();
    if (!showArchived) {
      for (const beer of state.beers.filter((b) => b.archived)) {
        const key = beerGroupKey(beer);
        archivedHidden.set(key, (archivedHidden.get(key) || 0) + 1);
      }
    }
    const hasFilters = Boolean(state.filters.search || state.filters.compStatus || state.filters.entryStatus || state.filters.award);
    const batchOrder = (a, b) =>
      (a.batch_number || "").localeCompare(b.batch_number || "", undefined, { numeric: true }) ||
      (a.created_at || "").localeCompare(b.created_at || "") || a.id - b.id;
    const rows = [];
    for (const [key, batches] of groups) {
      if ((listedCount.get(key) || 1) === 1 && !archivedHidden.get(key)) {
        rows.push(renderBeerRow(batches[0]));
        continue;
      }
      batches.sort(batchOrder);
      // Open the group while filtering, or when a batch of it was just edited.
      const expanded = expandedGroups.has(key) || hasFilters || batches.some((b) => b.id === state.focusBeerId);
      rows.push(renderBeerGroupRow(key, batches, archivedHidden.get(key) || 0, expanded));
      for (const beer of batches) rows.push(renderBeerRow(beer, key, !expanded));
    }

    els.mainContent.innerHTML = `
      ${inventory}
      <div class="beers-list-bar">
        <span class="muted-small">${groups.size} beer${groups.size === 1 ? "" : "s"} · ${filtered.length} batch${filtered.length === 1 ? "" : "es"}</span>
        ${archivedToggle}
      </div>
      <div class="comp-card">
        <div class="entries-table-wrap">
          <table class="entries-table beers-table">
            <thead>
              <tr>
                <th>Beer</th>
                <th>BJCP Style</th>
                <th>Competitions</th>
                <th>Brew-by &amp; Bottles</th>
                <th>Best Score</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${rows.join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // ---- Calendar view -------------------------------------------------------
  // Dates are handled as UTC midnight so local time zones and DST never shift a day.

  const CAL_MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  const CAL_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const CAL_TYPES = [
    { key: "prep", label: "Package/Bottle" },
    { key: "ship", label: "Target ship / drop-off" },
    { key: "deadline", label: "Shipping / drop-off deadline" },
    { key: "judging", label: "Judging" },
    { key: "myjudging", label: "I'm judging" },
    { key: "brew", label: "Brew by" },
  ];

  function isoFromUtc(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }

  function currentCalendarMonth() {
    if (/^\d{4}-\d{2}$/.test(state.calendarMonth)) return state.calendarMonth;
    const today = state.today || new Date().toISOString().slice(0, 10);
    return today.slice(0, 7);
  }

  function shiftCalendarMonth(delta) {
    const [y, m] = currentCalendarMonth().split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    state.calendarMonth = isoFromUtc(dt.getTime()).slice(0, 7);
    renderAll();
  }

  function calendarEventsFor(comp) {
    const dropoff = comp.delivery_method === "dropoff";
    // A competition only judged has nothing to package or ship.
    const events = comp.judging_only ? [] : [
      { type: "prep", date: comp.prep_date, label: "Package/Bottle" },
      { type: "ship", date: comp.target_ship_date, label: dropoff ? "Drop off" : "Ship" },
      { type: "deadline", date: comp.shipping_deadline, label: dropoff ? "Drop-off deadline" : "Ship deadline" },
      { type: "judging", date: comp.judging_date, label: "Judging" },
    ];
    for (const day of comp.judging ? comp.my_judging_days || [] : []) {
      events.push({ type: "myjudging", date: day, label: "I'm judging" });
    }
    return events.filter((ev) => ev.date);
  }

  function renderCalendarView(compMap) {
    const entriesByComp = new Map();
    for (const entry of state.entries) {
      if (!entryMatchesFilters(entry, compMap)) continue;
      if (!entriesByComp.has(entry.competition_id)) entriesByComp.set(entry.competition_id, []);
      entriesByComp.get(entry.competition_id).push(entry);
    }
    const comps = state.competitions.filter((c) => compMatchesFilters(c, entriesByComp.get(c.id) || []));

    const typeOrder = Object.fromEntries(CAL_TYPES.map((t, i) => [t.key, i]));
    const byDate = new Map();
    for (const comp of comps) {
      for (const ev of calendarEventsFor(comp)) {
        if (!byDate.has(ev.date)) byDate.set(ev.date, []);
        byDate.get(ev.date).push({ ...ev, comp });
      }
    }
    for (const beer of state.beers) {
      if (!beer.brew_by || beer.status !== "Planned") continue;
      if (state.filters.search && !beerMatchesFilters(beer)) continue;
      if (!byDate.has(beer.brew_by)) byDate.set(beer.brew_by, []);
      byDate.get(beer.brew_by).push({ type: "brew", date: beer.brew_by, label: "Brew by", beer,
        comp: { id: null, name: beer.name } });
    }
    for (const list of byDate.values()) {
      list.sort((a, b) => typeOrder[a.type] - typeOrder[b.type] || a.comp.name.localeCompare(b.comp.name));
    }

    const month = currentCalendarMonth();
    const [y, m] = month.split("-").map(Number);
    const firstMs = Date.UTC(y, m - 1, 1);
    const startMs = firstMs - new Date(firstMs).getUTCDay() * 86400000;
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const weeks = Math.ceil((new Date(firstMs).getUTCDay() + daysInMonth) / 7);
    const today = state.today;

    let monthEventCount = 0;
    const cells = [];
    for (let i = 0; i < weeks * 7; i += 1) {
      const iso = isoFromUtc(startMs + i * 86400000);
      const inMonth = iso.slice(0, 7) === month;
      const events = byDate.get(iso) || [];
      if (inMonth) monthEventCount += events.length;
      const classes = ["cal-day"];
      if (!inMonth) classes.push("cal-outside");
      if (iso === today) classes.push("cal-today");
      if (today && iso < today) classes.push("cal-past");
      const items = events
        .map(
          (ev) => `
            <button type="button" class="cal-event cal-${ev.type}" ${ev.beer ? `data-action="open-beer" data-beer-id="${ev.beer.id}"` : `data-action="open-comp" data-comp-id="${ev.comp.id}"`}
              title="${escapeHtml(`${ev.label}: ${ev.comp.name} (${formatDate(ev.date)})`)}">
              <span class="cal-event-kind">${escapeHtml(ev.label)}</span>
              <span class="cal-event-name">${escapeHtml(ev.comp.name)}</span>
            </button>`
        )
        .join("");
      cells.push(`
        <div class="${classes.join(" ")}">
          <div class="cal-date"${iso === today ? ' aria-current="date"' : ""}>${Number(iso.slice(8, 10))}</div>
          ${items}
        </div>`);
    }

    const legend = CAL_TYPES.map(
      (t) => `<span class="cal-legend-item"><span class="cal-swatch cal-${t.key}"></span>${escapeHtml(t.label)}</span>`
    ).join("");
    const isCurrentMonth = today && today.slice(0, 7) === month;

    els.mainContent.innerHTML = `
      <section class="cal-wrap" aria-label="Competition calendar">
        <div class="cal-header">
          <div class="cal-nav">
            <button class="btn btn-ghost btn-sm" type="button" data-action="cal-prev" aria-label="Previous month">‹</button>
            <h2 class="cal-title">${CAL_MONTHS[m - 1]} ${y}</h2>
            <button class="btn btn-ghost btn-sm" type="button" data-action="cal-next" aria-label="Next month">›</button>
            ${isCurrentMonth ? "" : '<button class="btn btn-secondary btn-sm" type="button" data-action="cal-today">Today</button>'}
          </div>
          <div class="cal-legend">${legend}</div>
        </div>
        <div class="cal-grid">
          ${CAL_WEEKDAYS.map((d) => `<div class="cal-weekday">${d}</div>`).join("")}
          ${cells.join("")}
        </div>
        ${
          monthEventCount
            ? ""
            : `<p class="cal-empty muted-small">No competition dates in ${CAL_MONTHS[m - 1]}${comps.length ? "" : " (no competitions match your filters)"}.</p>`
        }
      </section>
    `;
  }

  // ---- Results view --------------------------------------------------------

  function fmtScore(v) {
    return v === null || v === undefined ? "—" : Number(v).toFixed(1);
  }

  function fmtPct(v) {
    return v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`;
  }

  // Score over time: one series, so no legend. Each point has a hover title.
  function renderTrendChart(points) {
    if (points.length < 2) {
      return `<p class="muted-small">Score at least two entries to see a trend.</p>`;
    }
    const W = 720;
    const H = 220;
    const pad = { l: 36, r: 12, t: 12, b: 28 };
    const scores = points.map((p) => p.score);
    const lo = Math.max(0, Math.floor((Math.min(...scores) - 2) / 5) * 5);
    const hi = Math.min(50, Math.ceil((Math.max(...scores) + 2) / 5) * 5);
    const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / (points.length - 1);
    const y = (v) => pad.t + ((hi - v) * (H - pad.t - pad.b)) / Math.max(1, hi - lo);
    const grid = [];
    for (let v = lo; v <= hi; v += 5) {
      grid.push(`<line class="chart-grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" />
        <text class="chart-axis" x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`);
    }
    const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
    // Median: the middle score, so a few very low or high scores don't pull it around.
    const sorted = [...scores].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    const first = points[0].date;
    const last = points[points.length - 1].date;
    const dots = points
      .map(
        (p, i) => `<g class="chart-point">
          <circle class="chart-hit" cx="${x(i)}" cy="${y(p.score)}" r="12" />
          <circle class="chart-dot" cx="${x(i)}" cy="${y(p.score)}" r="4.5" />
          <title>${escapeHtml(`${formatDate(p.date)} · ${p.beer_name} · ${p.competition_name}: ${p.score}`)}</title>
        </g>`
      )
      .join("");
    return `
      <svg class="trend-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Scores over time, ${points.length} scored entries">
        ${grid.join("")}
        <path class="chart-line" d="${path}" />
        ${dots}
        <line class="chart-median" x1="${pad.l}" x2="${W - pad.r}" y1="${y(median)}" y2="${y(median)}"><title>Median ${median.toFixed(1)}</title></line>
        <text class="chart-median-label" x="${W - pad.r - 4}" y="${y(median) - 5}" text-anchor="end">Median ${median.toFixed(1)}</text>
        <text class="chart-axis" x="${pad.l}" y="${H - 8}">${escapeHtml(formatDate(first))}</text>
        <text class="chart-axis" x="${W - pad.r}" y="${H - 8}" text-anchor="end">${escapeHtml(formatDate(last))}</text>
      </svg>`;
  }

  function renderLeaderTable(title, rows, nameLabel, limit = 10) {
    if (!rows.length) return "";
    return `
      <section class="results-panel">
        <h3>${escapeHtml(title)}</h3>
        <div class="entries-table-wrap">
          <table class="entries-table compact">
            <thead><tr><th>${escapeHtml(nameLabel)}</th><th>Judged</th><th>Medals</th><th>All placings</th><th>BOS</th><th>Medal rate</th><th>Avg</th></tr></thead>
            <tbody>
              ${rows
                .slice(0, limit)
                .map(
                  (r) => `<tr><td>${escapeHtml(r.name)}</td><td>${r.entries}</td><td><strong>${r.medals}</strong></td>
                    <td>${r.placings}</td><td>${r.bos}</td><td>${fmtPct(r.medal_rate)}</td><td>${fmtScore(r.avg_score)}</td></tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  function renderStyleAverages(rows) {
    const scored = rows.filter((r) => r.avg_score !== null).sort((a, b) => b.avg_score - a.avg_score);
    if (!scored.length) return "";
    return `
      <section class="results-panel">
        <h3>Average score by style</h3>
        <div class="bar-list">
          ${scored
            .map(
              (r) => `
            <div class="bar-row" title="${escapeHtml(`${r.name}: ${fmtScore(r.avg_score)} average over ${r.entries} judged`)}">
              <span class="bar-label">${escapeHtml(r.name)}</span>
              <span class="bar-track"><span class="bar-fill" style="width:${(r.avg_score / 50) * 100}%"></span></span>
              <span class="bar-value">${fmtScore(r.avg_score)}</span>
            </div>`
            )
            .join("")}
        </div>
      </section>`;
  }

  function renderSectionAverages(sections) {
    const any = SECTIONS.some((sec) => sections[sec.key] && sections[sec.key].avg !== null);
    if (!any) return "";
    return `
      <section class="results-panel">
        <h3>Score sheet sections <span class="muted-small">(all judge sheets, % of the most points)</span></h3>
        <div class="bar-list">
          ${SECTIONS.map((sec) => {
            const d = sections[sec.key] || {};
            const pct = d.avg === null || d.avg === undefined ? 0 : (d.avg / sec.max) * 100;
            return `
              <div class="bar-row" title="${escapeHtml(`${sec.label}: ${fmtScore(d.avg)} of ${sec.max} across ${d.count || 0} sheets`)}">
                <span class="bar-label">${sec.label}</span>
                <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>
                <span class="bar-value">${fmtScore(d.avg)} / ${sec.max}</span>
              </div>`;
          }).join("")}
        </div>
      </section>`;
  }

  function renderBatchGroups(groups) {
    if (!groups.length) {
      return `
        <section class="results-panel">
          <h3>Batch comparison</h3>
          <p class="muted-small">Give two or more beers the same name, with different batch numbers, to compare their batches here.</p>
        </section>`;
    }
    return `
      <section class="results-panel">
        <h3>Batch comparison</h3>
        ${groups
          .map(
            (g) => `
          <h4>${escapeHtml(g.recipe)}</h4>
          <div class="entries-table-wrap">
            <table class="entries-table compact">
              <thead><tr><th>Batch</th><th>Beer</th><th>Status</th><th>Entries</th><th>Avg</th><th>Best</th><th>Medals</th>
                ${SECTIONS.map((sec) => `<th title="${sec.label} average, out of ${sec.max}">${sec.label.slice(0, 5)}.</th>`).join("")}</tr></thead>
              <tbody>
                ${g.batches
                  .map(
                    (b) => `<tr>
                      <td>${b.batch_number ? `#${escapeHtml(b.batch_number)}` : '<span class="muted-small">—</span>'}</td>
                      <td><button class="link-btn" type="button" data-action="open-beer" data-beer-id="${b.beer_id}">${escapeHtml(b.name)}</button></td>
                      <td>${escapeHtml(b.status)}</td><td>${b.entry_count}</td><td>${fmtScore(b.avg_score)}</td>
                      <td>${fmtScore(b.best_score)}</td><td>${(state.metrics ? state.metrics.results : []).filter((r) => r.beer_id === b.beer_id).reduce((n, r) => n + entryWins(r), 0)}</td>
                      ${SECTIONS.map((sec) => `<td>${fmtScore((b.section_averages || {})[sec.key])}</td>`).join("")}
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>`
          )
          .join("")}
      </section>`;
  }

  // ---- Results: headline numbers, year by year, and dig-deeper tables ----
  // Worked out here in the screens from the results data, so it runs the same on the
  // Python app and the Cloudflare Worker.

  const resultYear = (r) => (r.date || "").slice(0, 4) || "No date";
  // BJCP category of a style: "10C Weizenbock" -> "10", "M4A Braggot" -> "M4", "C1A ..." -> "C1".
  const styleCategory = (style) => {
    const m = /^\s*([A-Za-z]?\d+)/.exec(style || "");
    return m ? m[1].toUpperCase() : "";
  };
  const styleName = (r) => (r.bjcp_style || "").trim() || "No style";

  // BJCP 2021 beer categories 1-34, for the "medal in every beer category" goal.
  const BEER_CATEGORIES = [
    "American Standard Beer", "International Lager", "Czech Lager", "Pale Malty European Lager",
    "Pale Bitter European Beer", "Amber Malty European Lager", "Amber Bitter European Beer",
    "Dark European Lager", "Strong European Beer", "German Wheat Beer", "British Bitter",
    "Pale Commonwealth Beer", "Brown British Beer", "Scottish Ale", "Irish Beer", "Dark British Beer",
    "Strong British Ale", "Pale American Ale", "Amber and Brown American Beer", "American Porter and Stout",
    "IPA", "Strong American Ale", "European Sour Ale", "Belgian Ale", "Strong Belgian Ale",
    "Monastic Ale", "Historical Beer", "American Wild Ale", "Fruit Beer", "Spiced Beer",
    "Alternative Fermentables Beer", "Smoked Beer", "Wood Beer", "Specialty Beer",
  ];

  // Beer categories 1-34 with a 1st, 2nd or 3rd (or Best of Show), across all years and filters.
  function renderBeerCategoryGoal(allResults) {
    const entered = new Map();
    const medaled = new Set();
    for (const r of allResults) {
      const c = styleCategory(r.bjcp_style);
      if (!/^\d+$/.test(c)) continue;
      entered.set(c, (entered.get(c) || 0) + 1);
      const { cat, bos } = entryPlaces(r);
      if (["1st", "2nd", "3rd"].includes(cat) || bos !== "None") medaled.add(c);
    }
    const missing = BEER_CATEGORIES.map((name, i) => ({ code: String(i + 1), name })).filter((c) => !medaled.has(c.code));
    const done = BEER_CATEGORIES.length - missing.length;
    return `<section class="results-panel">
        <h3>Medal in every beer category: ${done} of ${BEER_CATEGORIES.length} <span class="muted-small">(a 1st, 2nd or 3rd in BJCP categories 1–34, all years)</span></h3>
        ${missing.length
          ? `<p>Still to medal in:</p><div class="mhp-near">${missing.map((c) => {
              const n = entered.get(c.code) || 0;
              return `<span class="mhp-near-chip">${escapeHtml(c.code)} ${escapeHtml(c.name)} <span class="muted-small">${n ? `entered ${n}` : "never entered"}</span></span>`;
            }).join("")}</div>`
          : `<p>Done: a medal in all ${BEER_CATEGORIES.length} beer categories.</p>`}
      </section>`;
  }

  // Wins counted one by one: every category place (HM included) and every Best of Show
  // place is a win, so a 1st that also took BOS is two wins. "Placed" is an entry with
  // at least one win.
  function tallyResults(rows) {
    const t = { comps: new Set(), entries: 0, first: 0, second: 0, third: 0, hm: 0, bos1: 0, bos2: 0, bos3: 0, bosHm: 0,
      placed: 0, scores: [], styles: new Set(), stylesPlaced: new Set(), cats: new Set(), catsPlaced: new Set() };
    for (const r of rows) {
      const { cat, bos } = entryPlaces(r);
      const placed = cat !== "None" || bos !== "None";
      t.comps.add(r.competition_id);
      t.entries += 1;
      if (cat === "1st") t.first += 1;
      else if (cat === "2nd") t.second += 1;
      else if (cat === "3rd") t.third += 1;
      else if (cat.startsWith("HM")) t.hm += 1;
      if (bos === "1st") t.bos1 += 1;
      else if (bos === "2nd") t.bos2 += 1;
      else if (bos === "3rd") t.bos3 += 1;
      else if (bos.startsWith("HM")) t.bosHm += 1;
      if (placed) t.placed += 1;
      if (r.score !== null && r.score !== undefined) t.scores.push(Number(r.score));
      const style = (r.bjcp_style || "").trim();
      const category = styleCategory(style);
      if (style) {
        t.styles.add(style);
        if (placed) t.stylesPlaced.add(style);
      }
      if (category) {
        t.cats.add(category);
        if (placed) t.catsPlaced.add(category);
      }
    }
    t.bos = t.bos1 + t.bos2 + t.bos3 + t.bosHm;
    t.wins = t.first + t.second + t.third + t.hm + t.bos;
    t.avg = t.scores.length ? t.scores.reduce((x, y) => x + y, 0) / t.scores.length : null;
    t.best = t.scores.length ? Math.max(...t.scores) : null;
    t.rate = t.entries ? t.placed / t.entries : null;
    return t;
  }

  function groupResults(rows, keyFn) {
    const groups = new Map();
    for (const r of rows) {
      const k = keyFn(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    return groups;
  }

  const zeroCell = (v) => (v ? String(v) : '<span class="muted-small">0</span>');
  const bosText = (t) =>
    [t.bos1 && `${t.bos1}× 1st`, t.bos2 && `${t.bos2}× 2nd`, t.bos3 && `${t.bos3}× 3rd`, t.bosHm && `${t.bosHm}× HM`]
      .filter(Boolean)
      .join(", ") || '<span class="muted-small">—</span>';

  // A table with one row per group. opts.styleCols adds styles and categories placed in.
  function renderTallyTable(title, rows, keyFn, keyLabel, opts = {}) {
    if (!rows.length) return "";
    const groups = groupResults(rows, keyFn);
    const byWins = (a, b) => {
      const ta = tallyResults(groups.get(a));
      const tb = tallyResults(groups.get(b));
      return tb.wins - ta.wins || tb.placed - ta.placed || (tb.avg || 0) - (ta.avg || 0) || String(a).localeCompare(String(b), undefined, { numeric: true });
    };
    const tallies = new Map([...groups.keys()].map((k) => [k, tallyResults(groups.get(k))]));
    const byName = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
    const byRate = (a, b) => {
      const ta = tallies.get(a), tb = tallies.get(b);
      return (tb.rate || 0) - (ta.rate || 0) || tb.placed - ta.placed || tb.wins - ta.wins || byName(a, b);
    };
    const byBest = (a, b) => {
      const ta = tallies.get(a), tb = tallies.get(b);
      return (tb.best || 0) - (ta.best || 0) || (tb.avg || 0) - (ta.avg || 0) || tb.wins - ta.wins || byName(a, b);
    };
    const rankSort = opts.rankPicker ? { rate: byRate, best: byBest }[resultsRank] : null;
    const allKeys = [...groups.keys()].sort(rankSort || opts.sort || byWins);
    const keys = allKeys.slice(0, opts.limit || Infinity);
    const label = opts.label || ((k) => k);
    const extraHead = opts.styleCols ? '<th title="Styles placed in, of styles entered">Styles</th><th title="BJCP categories placed in, of categories entered">Categories</th>' : "";
    const line = (name, t, total = false) => `<tr${total ? ' class="tally-total"' : ""}>
        <td>${total ? `<strong>${escapeHtml(name)}</strong>` : name}</td>
        ${opts.noComps ? "" : `<td>${t.comps.size}</td>`}<td>${t.entries}</td>
        <td>${zeroCell(t.first)}</td><td>${zeroCell(t.second)}</td><td>${zeroCell(t.third)}</td><td>${zeroCell(t.hm)}</td>
        <td>${bosText(t)}</td><td><strong>${t.wins}</strong></td><td>${fmtPct(t.rate)}</td>
        <td>${fmtScore(t.avg)}</td><td>${fmtScore(t.best)}</td>
        ${opts.styleCols ? `<td>${t.stylesPlaced.size} of ${t.styles.size}</td><td>${t.catsPlaced.size} of ${t.cats.size}</td>` : ""}</tr>`;
    return `
      <section class="results-panel">
        <h3>${escapeHtml(title)}${opts.note ? ` <span class="muted-small">${escapeHtml(opts.note)}</span>` : ""}${shownOf(keys.length, allKeys.length)}</h3>
        ${opts.rankPicker ? `<label class="breakdown-picker results-rank"><span>Rank by</span>
          <select class="input" data-action="results-rank" aria-label="Rank by">
            ${RESULTS_RANKS.map(([k, l]) => `<option value="${k}"${k === resultsRank ? " selected" : ""}>${l}</option>`).join("")}
          </select></label>` : ""}
        <div class="entries-table-wrap">
          <table class="entries-table compact">
            <thead><tr><th>${escapeHtml(keyLabel)}</th>${opts.noComps ? "" : "<th>Comps</th>"}<th>Judged</th><th>1st</th><th>2nd</th><th>3rd</th><th>HM</th>
              <th>Best of Show</th><th title="Every place counted, HM and Best of Show included">Medals</th>
              <th title="Share of judged entries that placed (HM included)">Placing rate</th><th>Avg</th><th>Best</th>${extraHead}</tr></thead>
            <tbody>
              ${keys
                .map((k) => {
                  const rowsK = groups.get(k);
                  let html = line(label(k, rowsK), tallyResults(rowsK));
                  if (opts.subKeyFn) {
                    const subs = groupResults(rowsK, opts.subKeyFn);
                    if (subs.size > 1) {
                      html += [...subs.keys()]
                        .sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }))
                        .map((sk) => line(`<span class="tally-sub">${escapeHtml(sk)}</span>`, tallyResults(subs.get(sk))).replace("<tr>", '<tr class="tally-sub-row">'))
                        .join("");
                    }
                  }
                  return html;
                })
                .join("")}
              ${opts.total && keys.length > 1 ? line("All", tallyResults(rows), true) : ""}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  // How each competition went, newest first: every competition with judged entries.
  function renderByCompetition(results, limit = Infinity) {
    if (!results.length) return "";
    const comps = new Map(state.competitions.map((c) => [c.id, c]));
    const groups = groupResults(results, (r) => r.competition_id);
    const allIds = [...groups.keys()].sort((a, b) => {
      const da = groups.get(a)[0].date || "";
      const db = groups.get(b)[0].date || "";
      return db.localeCompare(da) || String(a).localeCompare(String(b));
    });
    const ids = allIds.slice(0, limit);
    const cell = (v) => (v ? String(v) : '<span class="muted-small">0</span>');
    const bosText = (t) =>
      [t.bos1 && `${t.bos1}× 1st`, t.bos2 && `${t.bos2}× 2nd`, t.bos3 && `${t.bos3}× 3rd`, t.bosHm && `${t.bosHm}× HM`]
        .filter(Boolean)
        .join(", ") || '<span class="muted-small">—</span>';
    return `
      <section class="results-panel">
        <h3>Results by competition <span class="muted-small">(newest first)</span>${shownOf(ids.length, allIds.length)}</h3>
        <div class="entries-table-wrap">
          <table class="entries-table compact">
            <thead><tr><th>Date</th><th>Competition</th><th>State</th><th>Judged</th><th>1st</th><th>2nd</th><th>3rd</th><th>HM</th>
              <th>Best of Show</th><th title="Every place counted, HM and Best of Show included">Medals</th><th>Avg</th><th>Best</th></tr></thead>
            <tbody>
              ${ids
                .map((id) => {
                  const rows = groups.get(id);
                  const t = tallyResults(rows);
                  const c = comps.get(id) || {};
                  const best = t.scores.length ? Math.max(...t.scores) : null;
                  return `<tr><td>${escapeHtml(formatDate(rows[0].date))}</td><td>${escapeHtml(rows[0].competition_name)}</td>
                    <td>${escapeHtml(c.location || "") || '<span class="muted-small">—</span>'}</td><td>${t.entries}</td>
                    <td>${cell(t.first)}</td><td>${cell(t.second)}</td><td>${cell(t.third)}</td><td>${cell(t.hm)}</td>
                    <td>${bosText(t)}</td><td><strong>${t.wins}</strong></td><td>${fmtScore(t.avg)}</td><td>${fmtScore(best)}</td></tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  function renderAllResults(allResults, limit = Infinity) {
    const results = allResults.slice(0, limit);
    return `
        <section class="results-panel">
          <h3>All results${shownOf(results.length, allResults.length)}</h3>
          ${
            results.length
              ? `<div class="entries-table-wrap"><table class="entries-table compact">
                  <thead><tr><th>Date</th><th>Beer</th><th>Style</th><th>Competition</th><th>Score</th><th>Placing</th><th></th></tr></thead>
                  <tbody>
                    ${results
                      .map(
                        (r) => `<tr><td>${escapeHtml(formatDate(r.date))}</td><td>${escapeHtml(r.beer_name)}</td>
                          <td>${escapeHtml(r.bjcp_style) || "—"}</td><td>${escapeHtml(r.competition_name)}</td>
                          <td>${fmtScore(r.score)}</td><td>${placeBadges(r) || '<span class="muted-small">—</span>'}</td>
                          <td><button class="btn btn-ghost btn-sm" type="button" data-action="edit-entry" data-entry-id="${r.entry_id}">Edit</button></td></tr>`
                      )
                      .join("")}
                  </tbody></table></div>`
              : `<p class="muted-small">No judged entries match. Mark a competition Judged and enter scores and places to see results here.</p>`
          }
        </section>`;
  }

  // The year shown on the Results tab ("" = all years) and the dig-deeper table, both
  // remembered in this browser.
  const RESULTS_YEAR_KEY = "hb_results_year";
  const BREAKDOWN_KEY = "hb_results_breakdown";
  let resultsYear = String(loadStored(RESULTS_YEAR_KEY, "") || "");
  const BREAKDOWN_GROUPS = [
    ["Where", [["competition", "Competition"], ["state", "State"]]],
    ["What", [["beer", "Beer"], ["style", "Style"], ["category", "Category"], ["batches", "Batch comparison"], ["style-avg", "Average score by style"]]],
    ["All", [["all", "All results"]]],
  ];
  const BREAKDOWN_KEYS = BREAKDOWN_GROUPS.flatMap(([, items]) => items.map(([key]) => key));
  let resultsBreakdown = loadStored(BREAKDOWN_KEY, "competition");
  // How many rows the View tables show: 10, 20 or all (0).
  const RESULTS_LIMIT_KEY = "hb_results_limit";
  const RESULTS_LIMITS = [[10, "Top 10"], [20, "Top 20"], [0, "All"]];
  let resultsLimit = Number(loadStored(RESULTS_LIMIT_KEY, 10));
  if (!RESULTS_LIMITS.some(([n]) => n === resultsLimit)) resultsLimit = 10;
  // How the Results by beer table is ranked: most medals, best placing rate, or best score.
  const RESULTS_RANK_KEY = "hb_results_rank";
  const RESULTS_RANKS = [["medals", "Most medals"], ["rate", "Placing rate"], ["best", "Best score"]];
  let resultsRank = loadStored(RESULTS_RANK_KEY, "medals");
  if (!RESULTS_RANKS.some(([k]) => k === resultsRank)) resultsRank = "medals";

  // "(showing 10 of 70)" when a table is cut short, or "(70)" when it shows everything.
  function shownOf(shown, total) {
    return ` <span class="muted-small">(${shown < total ? `showing ${shown} of ${total}` : total})</span>`;
  }

  function renderDigDeeper(results, m) {
    if (!BREAKDOWN_KEYS.includes(resultsBreakdown)) resultsBreakdown = "competition";
    const compState = new Map(state.competitions.map((c) => [c.id, (c.location || "").trim()]));
    const stateOf = (r) => compState.get(r.competition_id) || "No state";
    const catLabel = (k, rows) => {
      const styles = [...new Set(rows.map(styleName))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      return `<span title="${escapeHtml(styles.join(", "))}">${escapeHtml(k)}</span> <span class="muted-small">${escapeHtml(styles.length === 1 ? styles[0] : `${styles.length} styles`)}</span>`;
    };
    const styleAverages = () => {
      const groups = groupResults(results, styleName);
      return [...groups.entries()].map(([name, rows]) => {
        const t = tallyResults(rows);
        return { name, avg_score: t.avg, entries: t.entries };
      });
    };
    const limit = resultsLimit || Infinity;
    const empty = `<section class="results-panel"><p class="muted-small">No judged entries match. Mark a competition Judged and enter scores and places to see results here.</p></section>`;
    const body = results.length
      ? {
          competition: () => renderByCompetition(results, limit),
          state: () => renderTallyTable("Results by state", results, stateOf, "State", { label: (k) => escapeHtml(k), total: true, limit }),
          beer: () => renderTallyTable("Results by beer", results, (r) => r.beer_name || "No name", "Beer", { label: (k) => escapeHtml(k), note: "(all batches of a beer together)", limit, rankPicker: true }),
          style: () => renderTallyTable("Results by style", results, styleName, "Style", { label: (k) => escapeHtml(k), limit }),
          category: () => renderTallyTable("Results by category", results, (r) => styleCategory(r.bjcp_style) || "None", "Category", { label: catLabel, note: "(BJCP category, with each style under it)", limit, subKeyFn: styleName }),
          batches: () => {
            const groups = m.batch_groups.slice(0, limit);
            const more = groups.length < m.batch_groups.length ? `<p class="muted-small">Showing ${groups.length} of ${m.batch_groups.length} beers with more than one batch.</p>` : "";
            return renderBatchGroups(groups) + more + (resultsYear ? '<p class="muted-small">Batch comparison covers all years.</p>' : "");
          },
          "style-avg": () => {
            const rows = styleAverages().filter((r) => r.avg_score !== null).sort((a, b) => b.avg_score - a.avg_score);
            const shown = rows.slice(0, limit);
            return renderStyleAverages(shown) + (shown.length < rows.length ? `<p class="muted-small">Showing the top ${shown.length} of ${rows.length} styles.</p>` : "");
          },
          all: () => renderAllResults(results, limit),
        }[resultsBreakdown]() || empty
      : empty;
    return `
      <div class="breakdown-panel">
        <div class="view-bar">
        <label class="breakdown-picker">
          <span>View</span>
          <select class="input" data-action="results-breakdown" aria-label="View">
            ${BREAKDOWN_GROUPS.map(
              ([group, items]) => `<optgroup label="${group}">${items
                .map(([key, label]) => `<option value="${key}"${key === resultsBreakdown ? " selected" : ""}>${label}</option>`)
                .join("")}</optgroup>`
            ).join("")}
          </select>
        </label>
        <div class="limit-picker" role="radiogroup" aria-label="Rows to show">
          ${RESULTS_LIMITS.map(
            ([n, label]) => `<label class="limit-option"><input type="radio" name="results-limit" data-action="results-limit" value="${n}"${n === resultsLimit ? " checked" : ""} /> ${label}</label>`
          ).join("")}
        </div>
        </div>
        ${body}
      </div>`;
  }

  function renderResultsView() {
    const m = state.metrics;
    if (!m) {
      els.mainContent.innerHTML = `<div class="empty-state"><h3>No results yet</h3></div>`;
      return;
    }
    const q = (state.filters.search || "").toLowerCase();
    const matching = m.results.filter(
      (r) =>
        (!q || [r.beer_name, r.bjcp_style, r.competition_name].join(" ").toLowerCase().includes(q)) &&
        (!state.filters.award || entryHasAward(r, state.filters.award))
    );
    const years = [...new Set(m.results.map(resultYear))].sort().reverse();
    if (resultsYear && !years.includes(resultsYear)) resultsYear = "";
    const results = resultsYear ? matching.filter((r) => resultYear(r) === resultsYear) : matching;
    const t = tallyResults(results);
    const tiles = [
      ["Medals", t.wins, `${t.first} 1st · ${t.second} 2nd · ${t.third} 3rd · ${t.hm} HM · ${t.bos} BOS`],
      ["Placing rate", fmtPct(t.rate), `${t.placed} of ${t.entries} judged entries placed`],
      ["Average score", fmtScore(t.avg), `${t.scores.length} scored · best ${fmtScore(t.best)}`],
      ["Styles placed", `${t.stylesPlaced.size} of ${t.styles.size}`, "styles entered"],
      ["Categories placed", `${t.catsPlaced.size} of ${t.cats.size}`, "BJCP categories entered"],
    ];
    const trend = m.score_trend.filter((p) => !resultsYear || (p.date || "").slice(0, 4) === resultsYear);
    els.mainContent.innerHTML = `
      <div class="results-wrap">
        <div class="results-yearbar">
          <label class="breakdown-picker">
            <span>Year</span>
            <select class="input" data-action="results-year" aria-label="Results year">
              <option value="">All years</option>
              ${years.map((y) => `<option value="${escapeHtml(y)}"${y === resultsYear ? " selected" : ""}>${escapeHtml(y)}</option>`).join("")}
            </select>
          </label>
        </div>
        <section class="summary-grid results-tiles">
          ${tiles
            .map(
              ([label, value, sub]) => `<article class="stat-card"><div class="stat-label">${escapeHtml(label)}</div>
                <div class="stat-value">${escapeHtml(String(value))}</div>
                <div class="stat-sub">${escapeHtml(sub)}</div></article>`
            )
            .join("")}
        </section>
        <p class="muted-small">Medals count every place, HM and Best of Show included: a 1st that also took Best of Show is two medals.</p>
        ${renderBeerCategoryGoal(m.results)}
        ${renderTallyTable("Year by year", results, resultYear, "Year", { sort: (a, b) => b.localeCompare(a), styleCols: true, total: !resultsYear, label: (k) => escapeHtml(k) })}
        ${renderDigDeeper(results, m)}
        ${renderSectionAverages(m.section_averages)}
        <section class="results-panel">
          <h3>Score trend${resultsYear ? ` <span class="muted-small">(${escapeHtml(resultsYear)})</span>` : ""}</h3>
          ${renderTrendChart(trend)}
        </section>
      </div>`;
  }

  // ------------------------------------------------------------------ MHP tab
  // The Master Homebrewer Program record. Only a server that answers /api/mhp (the
  // Cloudflare version) shows this tab; elsewhere it stays hidden.
  async function showMhpTabIfAvailable() {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const health = await res.json();
      if (health.platform === "cloudflare") els.tabMhp.classList.remove("hidden");
    } catch (err) {
      /* no MHP tab */
    }
  }

  let mhpStylesOpen = false;
  const mhpOpenCats = new Set();
  let mhpStylesSort = loadStored("hb_mhp_sort", "category");
  async function loadMhp(refresh = false) {
    state.mhpLoading = true;
    try {
      state.mhp = await apiRequest(`/api/mhp${refresh ? "?refresh=1" : ""}`);
    } catch (err) {
      state.mhp = { configured: true, error: err.message };
    }
    state.mhpLoading = false;
    if (state.view === "mhp") renderMhpView();
  }

  function mhpLinkForm(message) {
    return `
      <section class="results-panel mhp-link">
        <h3>Your MHP record</h3>
        <p class="muted-small">${message}</p>
        <div class="mhp-link-row">
          <input class="input" id="mhpLinkInput" type="url" placeholder="https://docs.google.com/spreadsheets/d/... or https://drive.google.com/file/d/..." />
          <button class="btn btn-primary" type="button" id="mhpLinkSave">Save link</button>
        </div>
        <p class="muted-small">Use the link to your current MHP file (e.g. "YOUR NAME 2026.xlsx"). It's kept in your tracker's database only.</p>
      </section>`;
  }

  function renderMhpView() {
    const d = state.mhp;
    if (!d) {
      els.mainContent.innerHTML = `<div class="empty-state"><h3>Loading your MHP record…</h3></div>`;
      if (!state.mhpLoading) loadMhp();
      return;
    }
    if (!d.configured) {
      els.mainContent.innerHTML = `<div class="results-wrap">${mhpLinkForm("Paste the link to your MHP spreadsheet. The tracker reads it from Google Drive, so it stays up to date as MHP updates it.")}</div>`;
      wireMhp();
      return;
    }
    if (d.error) {
      els.mainContent.innerHTML = `<div class="results-wrap">
        <div class="comp-followup">${escapeHtml(d.error)} <button class="btn btn-secondary btn-sm" type="button" data-mhp="refresh">Try again</button></div>
        ${mhpLinkForm("Or paste a different link:")}</div>`;
      wireMhp();
      return;
    }

    const stars = d.stars || {};
    const starText = ["gold", "silver", "bronze"].filter((k) => stars[k]).map((k) => `${stars[k]} ${k[0].toUpperCase()}${k.slice(1)}`).join(" · ") || "None yet";
    const nb = d.next_bump;
    const bumpRows = nb ? nb.items.map((it) => `
      <li class="${it.met ? "mhp-met" : "mhp-short"}">
        <span class="mhp-check">${it.met ? "✓" : "○"}</span>
        <span class="mhp-req">${escapeHtml(it.label)}</span>
        <span class="mhp-have">${it.have} of ${it.need}</span>
        <span class="mhp-gap">${it.met ? "Met" : `Need ${it.short} more`}</span>
        ${it.groups ? `<div class="muted-small mhp-groups">${Object.entries(it.groups).map(([k, v]) => `${escapeHtml(k)} ${v}`).join(" · ")}</div>` : ""}
      </li>`).join("") : "";
    const counts = d.score_counts || { thresholds: [], rows: [] };
    const awards = [...(d.awards || [])].sort((a, b) => (b.count / b.target) - (a.count / a.target));
    const scoreClass = (v) => (v >= 43 ? "s43" : v >= 38 ? "s38" : v >= 30 ? "s30" : v >= 21 ? "s21" : "s0");
    // Best tracker score per subcategory code ("34B"), to set beside the MHP's own number.
    // Scored tracker entries with their style code ("21B", "21B2", "M4A") and style name.
    const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    // The MHP counts each sheet's top single-judge score, so that is what's compared here:
    // the highest judge total on the entry, or its final score when no judge totals are kept.
    const entriesById = new Map(state.entries.map((e) => [Number(e.id), e]));
    const scored = [];
    for (const r of (state.metrics && state.metrics.results) || []) {
      const m = /^\s*([A-Za-z]?\d+[A-Za-z]\d?)\b\s*(.*)$/.exec(r.bjcp_style || "");
      if (!m) continue;
      const entry = entriesById.get(Number(r.entry_id));
      const judgeTops = ((entry && entry.judge_scores) || []).map((j) => j.total).filter((v) => v !== null && v !== undefined);
      const top = judgeTops.length ? Math.max(...judgeTops.map(Number)) : (r.score === null || r.score === undefined || r.score === "" ? null : Number(r.score));
      if (top === null) continue;
      scored.push({ r: { ...r, top, fromJudges: judgeTops.length > 0 }, code: m[1].toUpperCase(), name: norm(m[2]) });
    }
    // Best tracker entry for an MHP subcategory. Matches on the code; a numbered sub-style
    // ("21B2 Specialty IPA - Black") also matches its base code when the name agrees
    // ("21B Specialty IPA- Black"); mead and cider codes were renumbered between guideline
    // editions, so there the names must agree too; and an exact style name counts on its own
    // (a "27X Pre-Prohibition Porter" entry matches 27G).
    const trackerFor = (st) => {
      const code = String(st.code || "").toUpperCase();
      const name = norm(st.style);
      const words = name.split(" ").filter(Boolean);
      const sub = /^(\d+[A-Z])\d$/.exec(code);
      const lastWord = words[words.length - 1] || "";
      const hits = scored.filter((x) => {
        if (x.name && x.name === name) return true;
        if (x.code === code) return /^\d/.test(code) || (words[0] && x.name.includes(words[0]));
        if (sub && x.code === sub[1]) return lastWord && x.name.split(" ").includes(lastWord);
        return false;
      });
      hits.sort((a, b) => b.r.top - a.r.top);
      return hits.length ? hits[0].r : undefined;
    };
    // Category number from its subcategory codes: "34B" -> "34", "M1A" -> "M1", "X5" -> "X".
    const catNumber = (list) => {
      const m = /^([A-Za-z]?\d+|X)/i.exec(String((list[0] || {}).code || ""));
      return m ? m[1].toUpperCase() : "";
    };
    // Score sheet buttons for a tracker entry, opening the same preview as the entry's own chips.
    const sheetLinks = (r) => {
      const entry = state.entries.find((e) => Number(e.id) === Number(r.entry_id));
      const sheets = (entry && entry.score_sheets) || [];
      return sheets.map((sh, i) => ` <button type="button" class="link-btn mhp-sheet-link" data-action="preview-sheet" data-sheet-id="${sh.id}" title="${escapeHtml(sh.original_filename)}">📄 Sheet${sheets.length > 1 ? ` ${i + 1}` : ""}</button>`).join("");
    };
    // Top judge score, with the final score beside it when they differ.
    const trackerScore = (t) => `${fmtScore(t.top)}${t.fromJudges && t.score !== null && t.score !== undefined && Number(t.score) !== t.top ? ` <span class="muted-small">(final ${fmtScore(t.score)})</span>` : ""}`;
    const styleRow = (st, cat, showCat) => {
      const t = trackerFor(st);
      const diff = t ? !Number(st.score) && t.top > 0 : false;
      const search = [st.code, st.style, cat, t ? t.beer_name : "", t ? t.competition_name : ""].join(" ").toLowerCase();
      const html = `<tr class="mhp-style-row${diff ? " mhp-diff" : ""}" data-search="${escapeHtml(search)}">
        <td class="${showCat ? "" : "mhp-sub"}"><strong>${escapeHtml(st.code)}</strong> ${escapeHtml(st.style)}${showCat ? ` <span class="muted-small">${escapeHtml(cat)}</span>` : ""}</td>
        <td class="num"><span class="mhp-chip ${scoreClass(st.score)}">${st.score || "–"}</span></td>
        <td>${t ? `${trackerScore(t)} · ${escapeHtml(t.beer_name || "No name")} <span class="muted-small">${escapeHtml(t.competition_name || "")}</span>${sheetLinks(t)}` : '<span class="muted-small">–</span>'}</td>
      </tr>`;
      return { st, t, diff, html, mhp: Number(st.score) || 0, tracker: t ? t.top : 0 };
    };
    const byCat = new Map();
    for (const st of d.styles || []) {
      if (!byCat.has(st.category)) byCat.set(st.category, []);
      byCat.get(st.category).push(st);
    }

    els.mainContent.innerHTML = `
      <div class="results-wrap mhp">
        <section class="results-panel">
          <h3>Where I'm at <a class="field-link" href="https://www.masterhomebrewerprogram.com/mhp-lifetime-rankings/submit-a-scoresheetstar" target="_blank" rel="noopener">Submit a score sheet to MHP ↗</a></h3>
          <section class="summary-grid results-tiles">
            <article class="stat-card"><div class="stat-label">Rank</div><div class="stat-value mhp-rank">${escapeHtml(d.rank || "—")}</div>
              <div class="stat-sub">Member #${escapeHtml(d.member_number || "—")}${d.good_thru ? ` · good through ${escapeHtml(formatDate(d.good_thru))}` : ""}</div></article>
            <article class="stat-card"><div class="stat-label">Brewing stars</div><div class="stat-value">${(stars.gold || 0) + (stars.silver || 0) + (stars.bronze || 0)}</div>
              <div class="stat-sub">${escapeHtml(starText)}</div></article>
            ${counts.rows.length ? `<article class="stat-card"><div class="stat-label">Subcategories at 43+</div>
              <div class="stat-value">${counts.rows[0].values[counts.thresholds.indexOf("43+")] ?? "—"}</div>
              <div class="stat-sub">${counts.thresholds.map((t, i) => `${escapeHtml(t)}: ${counts.rows[0].values[i]}`).join(" · ")}</div></article>` : ""}
          </section>
        </section>

        ${nb ? `<section class="results-panel">
          <h3>Next bump: ${escapeHtml(nb.rank)} <span class="muted-small">(score sheets of ${nb.min_score} or more)</span></h3>
          ${nb.met ? `<p class="mhp-met">You meet every requirement. MHP should move you up at their next update.</p>` : ""}
          <ul class="mhp-checklist">${bumpRows}</ul>
        </section>` : ""}

        ${d.joat && d.joat.missing.length ? `<section class="results-panel">
          <h3>Jack of All Trades: ${d.joat.count} of ${d.joat.target} <span class="muted-small">(a 30+ in every category)</span></h3>
          <p>Need a 30+ in <strong>${d.joat.missing.length} more categor${d.joat.missing.length === 1 ? "y" : "ies"}</strong>:</p>
          <div class="mhp-near">${d.joat.missing.map((c) => `<span class="mhp-near-chip" title="Best so far: ${c.best || "none"}">${escapeHtml(c.category)} <span class="muted-small">${escapeHtml(c.codes.length > 1 ? `${c.codes[0]}–${c.codes[c.codes.length - 1]}` : c.codes[0])}</span></span>`).join("")}</div>
        </section>` : ""}

        <section class="results-panel">
          <h3>Styles reached at each score</h3>
          <p class="muted-small">How many subcategories (or, on the Categories row, categories) have a best score at or above each level.</p>
          <div class="entries-table-wrap"><table class="entries-table"><thead><tr><th></th>${counts.thresholds.map((t) => `<th>${escapeHtml(t)}</th>`).join("")}</tr></thead>
          <tbody>${counts.rows.map((r) => `<tr><td>${escapeHtml(r.label.replace(/ with min score/i, "").replace(/^All Subcats$/i, "All subcategories"))}</td>${r.values.map((v) => `<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        </section>

        <section class="results-panel">
          <h3>Awards</h3>
          <div class="mhp-awards">${awards.map((a) => `
            <div class="mhp-award"><div class="mhp-award-head"><span>${escapeHtml(a.name)}</span><span class="muted-small">${a.count} of ${a.target}</span></div>
            <div class="mhp-bar"><span style="width:${Math.min(100, Math.round((a.count / a.target) * 100))}%"></span></div></div>`).join("")}</div>
        </section>

        ${(d.star_details || []).length ? `<section class="results-panel"><h3>Stars earned</h3>
          <ul class="mhp-stars">${d.star_details.map((s) => `<li><strong>${escapeHtml(s.type)}</strong> · ${escapeHtml(s.for)}${s.details ? `<div class="muted-small">${escapeHtml(s.details)}</div>` : ""}</li>`).join("")}</ul></section>` : ""}

        <details class="results-panel mhp-styles"${mhpStylesOpen ? " open" : ""}><summary><h3>Best score in every subcategory</h3></summary>
          <p class="muted-small">MHP best is the score the MHP has on file from the sheets you submitted. Tracker best is your highest single-judge score in this app for the same subcategory (the final score where no judge scores are kept), the way the MHP counts it. <span class="mhp-diff-key">Highlighted</span>: scored in the tracker, but nothing on file with the MHP yet.</p>
          <div class="mhp-style-controls">
            <input class="input mhp-style-filter" type="search" placeholder="Search a style, code or beer (e.g. 34B, Pilz)" aria-label="Search subcategories" />
            <label class="breakdown-picker"><span>Sort</span>
              <select class="input mhp-style-sort" aria-label="Sort subcategories">
                <option value="category"${mhpStylesSort === "category" ? " selected" : ""}>By category</option>
                <option value="score"${mhpStylesSort === "score" ? " selected" : ""}>By high score</option>
              </select></label>
          </div>
          <div class="entries-table-wrap"><table class="entries-table mhp-style-table">
            <thead><tr><th>Category / subcategory</th><th class="num">MHP best</th><th>Tracker best</th></tr></thead>
            ${mhpStylesSort === "score"
              ? `<tbody class="mhp-cat open" data-cat="">${[...byCat.entries()]
                  .flatMap(([cat, list]) => list.map((st) => styleRow(st, cat, true)))
                  .sort((a, b) => b.mhp - a.mhp || b.tracker - a.tracker || a.st.code.localeCompare(b.st.code, undefined, { numeric: true }))
                  .map((r) => r.html).join("")}</tbody>`
              : [...byCat.entries()].map(([cat, list]) => {
              const rows = list.map((st) => styleRow(st, cat, false));
              const mhpTop = Math.max(0, ...rows.map((r) => r.mhp));
              const tTop = rows.map((r) => r.t).filter(Boolean).sort((a, b) => b.top - a.top)[0];
              const missing = rows.filter((r) => r.diff).length;
              const open = mhpOpenCats.has(cat);
              const num = catNumber(list);
              return `<tbody class="mhp-cat${open ? " open" : ""}" data-cat="${escapeHtml(`${num} ${cat}`)}">
                <tr class="mhp-cat-row" tabindex="0" role="button" aria-expanded="${open}">
                  <td><span class="mhp-caret">▸</span> <strong>${num ? `${escapeHtml(num)} · ` : ""}${escapeHtml(cat)}</strong> <span class="muted-small">${list.length} subcategor${list.length === 1 ? "y" : "ies"}${missing ? ` · ${missing} not on file with MHP` : ""}</span></td>
                  <td class="num"><span class="mhp-chip ${scoreClass(mhpTop)}">${mhpTop || "–"}</span></td>
                  <td>${tTop ? `${trackerScore(tTop)} · ${escapeHtml(tTop.beer_name || "No name")}` : '<span class="muted-small">–</span>'}</td>
                </tr>
                ${rows.map((r) => r.html).join("")}
              </tbody>`;
            }).join("")}
          </table></div>
        </details>

        <p class="muted-small">From your MHP file${d.fetched_at ? `, read ${escapeHtml(new Date(d.fetched_at).toLocaleString())}` : ""}.
          <button class="btn btn-ghost btn-sm" type="button" data-mhp="refresh">Refresh</button>
          ${d.source_url ? `<a href="${escapeHtml(d.source_url)}" target="_blank" rel="noopener noreferrer">Open the file ↗</a>` : ""}
          <button class="btn btn-ghost btn-sm" type="button" data-mhp="change">Change link</button></p>
      </div>`;
    wireMhp();
  }

  function wireMhp() {
    const details = els.mainContent.querySelector(".mhp-styles");
    if (details) details.addEventListener("toggle", () => { mhpStylesOpen = details.open; });
    for (const row of els.mainContent.querySelectorAll(".mhp-cat-row")) {
      const toggle = () => {
        const body = row.closest(".mhp-cat");
        const open = body.classList.toggle("open");
        row.setAttribute("aria-expanded", String(open));
        if (open) mhpOpenCats.add(body.dataset.cat); else mhpOpenCats.delete(body.dataset.cat);
      };
      row.addEventListener("click", toggle);
      row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    }
    const sortSel = els.mainContent.querySelector(".mhp-style-sort");
    if (sortSel) sortSel.addEventListener("change", () => {
      mhpStylesSort = sortSel.value === "score" ? "score" : "category";
      try { localStorage.setItem("hb_mhp_sort", JSON.stringify(mhpStylesSort)); } catch {}
      renderMhpView();
    });
    const filter = els.mainContent.querySelector(".mhp-style-filter");
    if (filter) {
      filter.addEventListener("input", () => {
        const q = filter.value.trim().toLowerCase();
        const table = els.mainContent.querySelector(".mhp-style-table");
        table.classList.toggle("searching", !!q);
        for (const body of table.querySelectorAll(".mhp-cat")) {
          let any = false;
          for (const tr of body.querySelectorAll(".mhp-style-row")) {
            const match = !q || tr.dataset.search.includes(q) || body.dataset.cat.toLowerCase().includes(q);
            tr.hidden = !match;
            if (match) any = true;
          }
          body.hidden = !!q && !any;
        }
      });
    }
    for (const btn of els.mainContent.querySelectorAll("[data-mhp=refresh]")) {
      btn.addEventListener("click", () => { state.mhp = null; renderMhpView(); loadMhp(true); });
    }
    for (const btn of els.mainContent.querySelectorAll("[data-mhp=change]")) {
      btn.addEventListener("click", () => { state.mhp = { configured: false }; renderMhpView(); });
    }
    const save = document.getElementById("mhpLinkSave");
    if (save) {
      save.addEventListener("click", async () => {
        const url = document.getElementById("mhpLinkInput").value.trim();
        if (!url) return;
        save.disabled = true;
        try {
          state.mhp = await apiRequest("/api/mhp/link", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url }),
          });
        } catch (err) {
          state.mhp = { configured: true, error: err.message };
        }
        renderMhpView();
      });
    }
  }

  function setView(view) {
    state.view = view;
    for (const [name, tab] of [
      ["competitions", els.tabCompetitions],
      ["calendar", els.tabCalendar],
      ["beers", els.tabBeers],
      ["entries", els.tabEntries],
      ["results", els.tabResults],
      ["mhp", els.tabMhp],
    ]) {
      tab.classList.toggle("active", name === view);
      tab.setAttribute("aria-selected", String(name === view));
    }
    renderAll();
  }

  // Minimized competition cards, remembered in this browser between visits.
  const COLLAPSED_KEY = "hb_collapsed_comps";
  function loadCollapsedComps() {
    try {
      const ids = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || "[]");
      return new Set(Array.isArray(ids) ? ids.map(Number) : []);
    } catch (err) {
      return new Set();
    }
  }
  const collapsedComps = loadCollapsedComps();
  function isCompCollapsed(id) {
    return collapsedComps.has(Number(id));
  }
  function setCompCollapsed(id, collapsed) {
    if (collapsed) collapsedComps.add(Number(id));
    else collapsedComps.delete(Number(id));
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsedComps]));
    } catch (err) {
      // Storage may be unavailable (private mode); the toggle still works for this visit.
    }
    const card = document.getElementById(`comp-${id}`);
    if (!card) return;
    card.classList.toggle("comp-card-collapsed", collapsed);
    const btn = card.querySelector("[data-action=\"toggle-comp\"]");
    if (btn) {
      btn.textContent = collapsed ? "+" : "\u2212";
      btn.title = collapsed ? "Maximize: show the beer entries" : "Minimize: hide the beer entries";
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    }
  }

  // After the Competitions view renders, scroll to the competition picked on the calendar.
  function focusPendingCompetition() {
    const id = state.focusCompId;
    state.focusCompId = null;
    if (id === null) return;
    const card = document.getElementById(`comp-${id}`);
    if (!card) return;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
    card.classList.remove("comp-card-focus");
    void card.offsetWidth; // restart the highlight animation
    card.classList.add("comp-card-focus");
  }

  function focusPendingBeer() {
    const id = state.focusBeerId;
    state.focusBeerId = null;
    if (id === null || id === undefined) return;
    const row = document.getElementById(`beer-${id}`);
    if (!row) return;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    row.classList.remove("row-focus");
    void row.offsetWidth;
    row.classList.add("row-focus");
  }

  function renderAll() {
    renderSummary();
    renderReminders();

    const hasFilters = Boolean(
      state.filters.search || state.filters.compStatus || state.filters.entryStatus || state.filters.award
    );
    els.btnClearFilters.classList.toggle("hidden", !hasFilters);

    const compMap = new Map(state.competitions.map((c) => [c.id, c]));
    if (state.view === "competitions") {
      renderCompetitionsView(compMap);
      focusPendingCompetition();
    } else if (state.view === "calendar") {
      renderCalendarView(compMap);
    } else if (state.view === "beers") {
      renderBeersView();
      focusPendingBeer();
    } else if (state.view === "results") {
      renderResultsView();
    } else if (state.view === "mhp") {
      renderMhpView();
    } else {
      renderEntriesView(compMap);
    }
  }

  function updateSchedulePreview() {
    const deadline = els.compShipDeadline.value;
    const prepDays = Number(els.compPrepDays.value || 0);
    const shipDays = Number(els.compShipDays.value || 0);
    if (!deadline) {
      els.compSchedulePreview.textContent = "Choose a shipping deadline to preview package & ship dates.";
      return;
    }
    const [y, m, d] = deadline.split("-").map(Number);
    const baseMs = Date.UTC(y, m - 1, d);
    const prepIso = new Date(baseMs - prepDays * 86400000).toISOString().slice(0, 10);
    const shipIso = new Date(baseMs - shipDays * 86400000).toISOString().slice(0, 10);
    els.compSchedulePreview.innerHTML = `
      <span><strong>Package/Bottle Date:</strong> ${escapeHtml(formatDate(prepIso))}</span>
      <span><strong>Target Ship Date:</strong> ${escapeHtml(formatDate(shipIso))}</span>
      <span><strong>Deadline:</strong> ${escapeHtml(formatDate(deadline))}</span>
    `;
  }

  function openCompetitionModal(comp = null) {
    els.compForm.reset();
    state.importRequestId += 1; // ignore any import still in flight
    state.importedDeadlines = null;
    els.btnImportComp.disabled = false;
    els.compImportStatus.textContent = "";
    els.compImportStatus.classList.remove("error");
    els.compImportBox.classList.toggle("hidden", Boolean(comp));
    if (comp) {
      els.compModalTitle.textContent = "Edit Competition";
      els.compId.value = String(comp.id);
      els.compName.value = comp.name;
      els.compOrganizer.value = comp.organizer || "";
      els.compLocation.value = comp.location || "";
      els.compWebsite.value = comp.website_url || "";
      els.compShipDeadline.value = comp.shipping_deadline;
      els.compJudgingDate.value = comp.judging_date || "";
      els.compPrepDays.value = String(comp.prep_lead_days);
      els.compShipDays.value = String(comp.ship_lead_days);
      els.compDeliveryMethod.value = comp.delivery_method || "mail";
      els.compManualStatus.value = comp.manual_status || "auto";
      els.compNotes.value = comp.notes || "";
      els.compEntered.checked = Boolean(comp.entered);
      els.compPaid.checked = Boolean(comp.paid);
      els.compEntryFee.value = comp.entry_fee ?? "";
      els.compBottles.value = comp.bottles_per_entry ?? "";
      els.compShippingCost.value = comp.shipping_cost ?? "";
      els.compJudging.checked = Boolean(comp.judging);
      els.compJudgingOnly.checked = Boolean(comp.judging_only);
      setJudgingDays(comp.my_judging_days || []);
    } else {
      els.compModalTitle.textContent = "Add Competition";
      els.compId.value = "";
      els.compPrepDays.value = "28";
      els.compShipDays.value = "5";
      els.compDeliveryMethod.value = "mail";
      els.compManualStatus.value = "auto";
      setJudgingDays([]);
    }
    syncJudgingForm();
    updateSchedulePreview();
    openModal(els.compModal);
  }

  // Judging days in the competition form: one date box per day.
  function setJudgingDays(days) {
    els.compJudgingDays.innerHTML = "";
    (days.length ? days : [""]).forEach((day) => addJudgingDayInput(day));
  }

  function addJudgingDayInput(value = "") {
    const wrap = document.createElement("span");
    wrap.className = "judging-day-input";
    wrap.innerHTML = `<input class="input" type="date" /><button class="btn btn-ghost btn-sm" type="button" title="Remove this day">×</button>`;
    wrap.querySelector("input").value = value;
    wrap.querySelector("button").addEventListener("click", () => {
      wrap.remove();
      if (!els.compJudgingDays.children.length) addJudgingDayInput();
    });
    els.compJudgingDays.appendChild(wrap);
    return wrap.querySelector("input");
  }

  function judgingDayValues() {
    return [...els.compJudgingDays.querySelectorAll("input")].map((i) => i.value).filter(Boolean);
  }

  // Judging only: nothing to ship, so the shipping fields are hidden and judging is implied.
  function syncJudgingForm() {
    const only = els.compJudgingOnly.checked;
    if (only) els.compJudging.checked = true;
    els.compJudging.disabled = only;
    const judging = els.compJudging.checked;
    els.compJudgingDaysField.classList.toggle("hidden", !judging);
    els.compForm.classList.toggle("comp-form-judging-only", only);
    els.compShipDeadline.required = !only;
    // A first judging day defaults to the competition's judging date.
    if (judging && !judgingDayValues().length && els.compJudgingDate.value) {
      els.compJudgingDays.querySelector("input").value = els.compJudgingDate.value;
    }
  }

  async function importCompetition() {
    let url = els.compImportUrl.value.trim();
    if (!url || els.btnImportComp.disabled) return;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`;

    const requestId = ++state.importRequestId;
    els.btnImportComp.disabled = true;
    els.compImportStatus.classList.remove("error");
    els.compImportStatus.textContent = "Reading competition page...";
    try {
      const data = await apiRequest("/api/competitions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (requestId !== state.importRequestId) return;

      const fields = [
        [els.compName, data.name],
        [els.compOrganizer, data.organizer],
        [els.compLocation, data.location],
        [els.compWebsite, data.website_url],
        [els.compShipDeadline, data.shipping_deadline],
        [els.compJudgingDate, data.judging_date],
        [els.compDeliveryMethod, data.delivery_method],
        [els.compNotes, data.notes],
        [els.compEntryFee, data.entry_fee ?? ""],
        [els.compBottles, data.bottles_per_entry ?? ""],
      ];
      for (const [el, value] of fields) {
        if (value) el.value = value;
      }
      state.importedDeadlines = { mail: data.mail_deadline, dropoff: data.dropoff_deadline };
      updateSchedulePreview();

      const missing = [];
      if (!data.name) missing.push("name");
      if (!data.shipping_deadline) missing.push("deadline");
      if (!data.judging_date) missing.push("judging date");
      els.compImportStatus.textContent = missing.length
        ? `Imported, but couldn't find: ${missing.join(", ")}. Check the details before saving.`
        : "Imported. Check the details before saving.";
    } catch (err) {
      if (requestId !== state.importRequestId) return;
      els.compImportStatus.classList.add("error");
      els.compImportStatus.textContent = err.message;
    } finally {
      if (requestId === state.importRequestId) els.btnImportComp.disabled = false;
    }
  }

  // After an import, follow the delivery method unless the deadline was edited by hand.
  function syncImportedDeadline() {
    const deadlines = state.importedDeadlines;
    if (!deadlines) return;
    const method = els.compDeliveryMethod.value;
    const other = method === "mail" ? "dropoff" : "mail";
    if (deadlines[method] && els.compShipDeadline.value === deadlines[other]) {
      els.compShipDeadline.value = deadlines[method];
      updateSchedulePreview();
    }
  }

  function renderModalExistingSheets() {
    if (!state.editingEntrySheets.length) {
      els.entryExistingSheets.innerHTML = `<span class="muted-small">No score sheets attached yet.</span>`;
      return;
    }
    els.entryExistingSheets.innerHTML = state.editingEntrySheets
      .map(
        (s) => `
        <div class="sheet-row">
          <span>📄 ${escapeHtml(s.original_filename)} <span class="muted-small">(${formatBytes(s.size_bytes)})</span></span>
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-action="preview-sheet" data-sheet-id="${s.id}">View</button>
            <a class="btn btn-ghost btn-sm" href="${escapeHtml(s.download_url)}" download>Download</a>
            <button class="btn btn-danger btn-sm" type="button" data-action="delete-sheet" data-sheet-id="${s.id}">Delete</button>
          </div>
        </div>`
      )
      .join("");
  }

  function compLabel(c) {
    return `${escapeHtml(c.name)} (${escapeHtml(formatDate(c.shipping_deadline))})`;
  }

  function fillEntryBeerFields() {
    const value = els.entryBeer.value;
    const beer = state.beers.find((b) => String(b.id) === value);
    if (beer) {
      els.entryBeerName.value = beer.name;
      els.entryStyle.value = beer.bjcp_style || "";
      els.entryBatchNotes.value = beer.batch_notes || "";
      els.entryBeerStatus.value = beer.status || "Planned";
      const others = (beer.entries || []).filter((e) => String(e.entry_id) !== els.entryId.value).length;
      els.entryBeerHint.textContent = others
        ? `Name, style, beer status and batch notes belong to the beer. Changing them here changes them in its ${others} other competition${others === 1 ? "" : "s"} too.`
        : "Name, style, beer status and batch notes belong to the beer and follow it into any competition.";
    } else if (value === "new") {
      els.entryBeerName.value = "";
      els.entryStyle.value = "";
      els.entryBatchNotes.value = "";
      els.entryBeerStatus.value = "Planned";
      els.entryBeerHint.textContent = "A new beer is saved, so you can enter it in other competitions later.";
    }
  }

  function openEntryModal(entry = null, defaultCompId = null) {
    if (!pickableComps(entry ? entry.competition_id : null, defaultCompId).length) {
      showToast(state.competitions.length
        ? "All your competitions are archived. Add one, or unarchive one first."
        : "Add a competition first before creating an entry.", true);
      openCompetitionModal();
      return;
    }
    els.entryForm.reset();
    els.entrySheetFiles.value = "";
    els.entryCompetition.innerHTML = pickableComps(entry ? entry.competition_id : null, defaultCompId)
      .map(
        (c) =>
          `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(formatDate(c.shipping_deadline))})</option>`
      )
      .join("");
    els.entryBeer.innerHTML =
      `<option value="new">+ New beer</option>` +
      pickableBeers(entry && entry.beer_id ? entry.beer_id : null)
        .map((b) => `<option value="${b.id}">${escapeHtml(b.name)}${b.bjcp_style ? ` (${escapeHtml(b.bjcp_style)})` : ""}</option>`)
        .join("");

    if (entry) {
      els.entryModalTitle.textContent = "Edit Beer Entry";
      els.entryBeer.value = entry.beer_id ? String(entry.beer_id) : "new";
      els.entryId.value = String(entry.id);
      els.entryCompetition.value = String(entry.competition_id);
      els.entryBeerName.value = entry.beer_name;
      els.entryStyle.value = entry.bjcp_style || "";
      const shippedOrJudged = entry.entry_status === "Shipped" || entry.entry_status === "Judged";
      els.entryCompStatus.value = shippedOrJudged ? entry.entry_status : "";
      els.entryBeerStatus.value = shippedOrJudged ? "Packaged" : entry.entry_status || "Planned";
      els.entryScore.value = entry.score !== null && entry.score !== undefined ? String(entry.score) : "";
      const places = entryPlaces(entry);
      // An unranked HM from older data stays choosable on that entry only.
      for (const [sel, value] of [[els.entryCategoryPlace, places.cat], [els.entryBosPlace, places.bos]]) {
        sel.querySelectorAll("option[data-legacy]").forEach((o) => o.remove());
        if (value !== "None" && ![...sel.options].some((o) => o.value === value)) {
          const label = value === "HM" ? "HM (unranked)" : value;
          sel.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(value)}" data-legacy="1">${escapeHtml(label)}</option>`);
        }
        sel.value = value;
      }
      state.editingJudges = withBlankJudges((entry.judge_scores || []).map((j) => ({ ...j })));
      els.entryBatchNotes.value = entry.batch_notes || "";
      els.entryJudgeNotes.value = entry.judge_notes || "";
      state.editingEntrySheets = [...(entry.score_sheets || [])];
    } else {
      els.entryModalTitle.textContent = "Add Beer Entry";
      els.entryId.value = "";
      if (defaultCompId) els.entryCompetition.value = String(defaultCompId);
      els.entryBeer.value = "new";
      els.entryBeerStatus.value = "Planned";
      els.entryCompStatus.value = "";
      for (const sel of [els.entryCategoryPlace, els.entryBosPlace]) {
        sel.querySelectorAll("option[data-legacy]").forEach((o) => o.remove());
        sel.value = "None";
      }
      state.editingJudges = withBlankJudges([]);
      state.editingEntrySheets = [];
    }
    fillEntryBeerFields();
    renderModalExistingSheets();
    renderJudgeRows();
    openModal(els.entryModal);
  }

  // A judge's total: the sum of the sections entered, or, with no sections, the total typed
  // in on its own (most sheets are kept as one number per judge).
  function judgeHasSections(j) {
    return SECTIONS.some((sec) => j[sec.key] !== null && j[sec.key] !== undefined && j[sec.key] !== "");
  }
  function judgeTotal(j) {
    const vals = SECTIONS.map((sec) => j[sec.key]).filter((v) => v !== null && v !== undefined && v !== "");
    if (vals.length) return vals.reduce((a, v) => a + Number(v), 0);
    return j.total === null || j.total === undefined || j.total === "" ? null : Number(j.total);
  }
  // The entry form starts with two judge rows (the usual count); + Judge sheet adds more.
  function withBlankJudges(list) {
    while (list.length < 2) list.push({ judge_name: "" });
    return list;
  }

  function renderJudgeRows() {
    const rows = state.editingJudges || [];
    els.judgeRows.innerHTML = rows.length
      ? rows
          .map(
            (j, i) => `
        <tr data-judge-index="${i}">
          <td><input class="input input-sm" data-judge-field="judge_name" maxlength="100" value="${escapeHtml(j.judge_name || "")}" placeholder="Judge ${i + 1}" /></td>
          ${SECTIONS.map(
            (sec) => `<td><input class="input input-sm" type="number" min="0" max="${sec.max}" step="0.5" data-judge-field="${sec.key}"
              value="${j[sec.key] ?? ""}" aria-label="${sec.label} out of ${sec.max}" /></td>`
          ).join("")}
          <td class="judge-total"><input class="input input-sm" type="number" min="0" max="50" step="0.5" data-judge-field="total"
              value="${judgeHasSections(j) ? judgeTotal(j) : (j.total ?? "")}"${judgeHasSections(j) ? " disabled title=\"Worked out from the sections\"" : ""} aria-label="Total out of 50" placeholder="/50" /></td>
          <td><button class="btn btn-ghost btn-sm" type="button" data-judge-remove="${i}" title="Remove this sheet">×</button></td>
        </tr>`
          )
          .join("")
      : `<tr><td colspan="8" class="muted-small">No judge sheets yet. Add one per judge: a total, or aroma, appearance, flavor, mouthfeel and overall.</td></tr>`;
    updateJudgeAvg();
  }

  function updateJudgeAvg() {
    const totals = (state.editingJudges || []).map(judgeTotal).filter((t) => t !== null);
    if (!totals.length) {
      els.judgeAvgLabel.textContent = "";
      els.btnUseJudgeAvg.classList.add("hidden");
      return;
    }
    const avg = Math.round((totals.reduce((a, t) => a + t, 0) / totals.length) * 2) / 2;
    els.judgeAvgLabel.textContent = `Judges' average: ${avg.toFixed(1)}`;
    els.btnUseJudgeAvg.dataset.avg = String(avg);
    els.btnUseJudgeAvg.classList.toggle("hidden", els.entryScore.value === String(avg));
  }

  function openBeerModal(beer = null, preselectCompId = null) {
    els.beerForm.reset();
    const enteredIn = new Set((beer ? beer.entries || [] : []).map((e) => e.competition_id));
    els.beerId.value = beer ? String(beer.id) : "";
    els.beerModalTitle.textContent = beer ? "Edit Beer" : "Add Beer";
    if (beer) {
      els.beerName.value = beer.name;
      els.beerStyle.value = beer.bjcp_style || "";
      els.beerBatchNotes.value = beer.batch_notes || "";
      els.beerStatus.value = beer.status || "Planned";
      els.beerBatchNumber.value = beer.batch_number || "";
      els.beerBottles.value = beer.bottles_packaged ?? "";
      els.beerReadyDays.value = beer.ready_days ?? "";
    } else {
      els.beerStatus.value = "Planned";
    }
    updateBeerPlanHint(beer);
    const beerComps = pickableComps(preselectCompId);
    els.beerCompChecks.innerHTML = beerComps.length
      ? beerComps
          .map((c) => {
            const entered = enteredIn.has(c.id);
            const checked = entered || c.id === preselectCompId;
            return `
              <label class="${entered ? "is-disabled" : ""}">
                <input type="checkbox" value="${c.id}" ${checked ? "checked" : ""} ${entered ? "disabled" : ""} />
                <span>${compLabel(c)}${entered ? ' <span class="muted-small">· entered</span>' : ""}</span>
              </label>`;
          })
          .join("")
      : `<span class="muted-small">${state.competitions.length ? "No open competitions (the rest are archived)" : "No competitions yet"}. You can enter this beer later.</span>`;
    const entryCount = beer ? (beer.entries || []).length : 0;
    els.beerEditHint.textContent = beer && entryCount
      ? `Changes to the name, style, status and notes show in all ${entryCount} competition${entryCount === 1 ? "" : "s"} it's entered in. To take it out of one, delete that entry.`
      : "";
    els.beerDeleteBtn.classList.toggle("hidden", !beer);
    els.beerDeleteBtn.disabled = false;
    els.beerDeleteBtn.title = entryCount ? `Also removes it from ${entryCount} competition${entryCount === 1 ? "" : "s"}` : "";
    openModal(els.beerModal);
  }

  // The style's estimated ready time, as the placeholder of the ready-time box.
  function estimateReadyDays(style) {
    const m = /^\s*(\d{1,2})\s*([A-Za-z])?\b/.exec(style || "");
    if (!m) return 35;
    const n = Number(m[1]);
    const key = `${n}${(m[2] || "").toUpperCase()}`;
    const table = {
      "9A": 70, "9B": 90, "9C": 70, 10: 21, 11: 21, 12: 21, "12C": 28, 13: 28, 14: 28, 15: 28, 16: 28,
      "17A": 42, "17B": 90, "17C": 60, "17D": 120, 18: 21, 19: 21, "19B": 35, 20: 28, "20C": 90,
      21: 21, "21C": 14, "22A": 28, "22B": 42, "22C": 120, "22D": 120, 23: 180, "23A": 28, "23G": 28,
      24: 28, 25: 35, "25C": 49, 26: 35, "26C": 56, "26D": 70, 27: 35, 28: 180, "28D": 28,
      29: 42, 30: 42, 31: 35, 32: 42, 33: 90, 34: 42,
    };
    if (table[key] !== undefined) return table[key];
    if (table[n] !== undefined) return table[n];
    return n >= 1 && n <= 8 ? 42 : 35;
  }

  function updateBeerPlanHint(beer) {
    const est = estimateReadyDays(els.beerStyle.value);
    els.beerReadyDays.placeholder = `Style estimate: ${est} days`;
    const bits = [];
    if (beer && beer.brew_by) {
      bits.push(`Brew by ${formatDate(beer.brew_by)} for its earliest competition still to ship${beer.brew_late ? " (late)" : ""}.`);
    }
    if (beer && beer.bottles_left !== null && beer.bottles_left !== undefined) {
      bits.push(`${beer.bottles_used} sent · ${beer.bottles_left} in stock · ${beer.bottles_reserved} reserved for competitions · ${beer.bottles_free} free.`);
    } else if (beer && beer.bottles_reserved) {
      bits.push(`${beer.bottles_reserved} bottles reserved for competitions it's entered in.`);
    }
    els.beerPlanHint.textContent = bits.join(" ");
  }

  // "Select all" ticks every beer not yet in the competition; once all are ticked it clears them.
  function addBeersOpenBoxes() {
    return [...els.addBeersChecks.querySelectorAll("input:not(:disabled)")];
  }

  function syncAddBeersAllBtn() {
    const boxes = addBeersOpenBoxes();
    els.addBeersAllBtn.classList.toggle("hidden", boxes.length === 0);
    els.addBeersAllBtn.textContent = boxes.length && boxes.every((b) => b.checked) ? "Clear all" : "Select all beers";
  }

  function openAddBeersModal(compId) {
    const comp = state.competitions.find((c) => c.id === compId);
    if (!comp) return;
    els.addBeersCompId.value = String(compId);
    els.addBeersModalTitle.textContent = `Add Beers to ${comp.name}`;
    // Archived beers stay out, unless already entered here.
    const offered = state.beers.filter((b) => !b.archived || (b.entries || []).some((e) => e.competition_id === compId));
    els.addBeersChecks.innerHTML = offered.length
      ? offered
          .map((b) => {
            const entered = (b.entries || []).some((e) => e.competition_id === compId);
            return `
              <label class="${entered ? "is-disabled" : ""}">
                <input type="checkbox" value="${b.id}" ${entered ? "checked disabled" : ""} />
                <span><strong>${escapeHtml(b.name)}</strong>${b.bjcp_style ? ` <span class="muted-small">${escapeHtml(b.bjcp_style)}</span>` : ""}${entered ? ' <span class="muted-small">· entered</span>' : ""}</span>
              </label>`;
          })
          .join("")
      : `<span class="muted-small">${state.beers.length ? "All your saved beers are archived. Unarchive one on the Beers tab, or add one" : "No saved beers yet. Add one"} with + New beer.</span>`;
    syncAddBeersAllBtn();
    openModal(els.addBeersModal);
  }

  async function uploadFilesToEntry(entryId, fileList) {
    if (!fileList || !fileList.length) return;
    const formData = new FormData();
    for (const file of fileList) {
      formData.append("files", file);
    }
    return apiRequest(`/api/entries/${entryId}/score-sheets`, {
      method: "POST",
      body: formData,
    });
  }

  function findSheetById(sheetId) {
    for (const entry of state.entries) {
      for (const sheet of entry.score_sheets || []) {
        if (Number(sheet.id) === Number(sheetId)) return sheet;
      }
    }
    return null;
  }

  function openPreviewModal(sheetId) {
    const sheet = findSheetById(sheetId);
    if (!sheet) return;
    state.previewSheetId = sheet.id;
    els.previewModalTitle.textContent = sheet.original_filename;
    els.previewModalMeta.textContent = `${sheet.mime_type} · ${formatBytes(sheet.size_bytes)}`;
    els.previewDownloadLink.href = sheet.download_url;
    els.previewBody.innerHTML = "";

    if (sheet.mime_type === "application/pdf") {
      const iframe = document.createElement("iframe");
      iframe.src = sheet.view_url;
      iframe.title = sheet.original_filename;
      els.previewBody.appendChild(iframe);
    } else {
      const img = document.createElement("img");
      img.src = sheet.view_url;
      img.alt = sheet.original_filename;
      els.previewBody.appendChild(img);
    }
    openModal(els.previewModal);
  }

  async function handleDeleteSheet(sheetId) {
    if (!window.confirm("Delete this score sheet permanently?")) return;
    await apiRequest(`/api/score-sheets/${sheetId}`, { method: "DELETE" });
    state.editingEntrySheets = state.editingEntrySheets.filter((s) => Number(s.id) !== Number(sheetId));
    renderModalExistingSheets();
    if (Number(state.previewSheetId) === Number(sheetId)) {
      closeModal(els.previewModal);
    }
    await loadDashboard();
    showToast("Score sheet deleted.");
  }

  // Mark a competition Shipped, Judged or back to Auto. For Shipped or Judged, when some of its
  // beers aren't marked that way yet, ask whether to mark them too.
  async function setCompetitionStatus(compId, status) {
    const comp = state.competitions.find((c) => c.id === compId);
    let applyToEntries = false;
    if (comp && (status === "shipped" || status === "judged")) {
      const label = status === "shipped" ? "Shipped" : "Judged";
      const skip = status === "shipped" ? ["Shipped", "Judged"] : ["Judged"];
      const pending = state.entries.filter((e) => e.competition_id === compId && !skip.includes(e.entry_status));
      if (pending.length) {
        const n = pending.length;
        applyToEntries = window.confirm(
          `Also mark the ${n} beer${n === 1 ? "" : "s"} in ${comp.name} as ${label}?\n\n` +
            pending.map((e) => `• ${e.beer_name}`).join("\n") +
            `\n\nOK marks the beers too. Cancel marks only the competition.`
        );
      }
    }
    await apiRequest(`/api/competitions/${compId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ manual_status: status, apply_to_entries: applyToEntries }),
    });
    return applyToEntries;
  }

  // ---- Printable bottling and packing lists ----
  function printListHtml(kind, comp) {
    const entries = state.entries
      .filter((e) => e.competition_id === comp.id)
      .sort((a, b) => String(a.beer_name).localeCompare(String(b.beer_name)));
    const beerMap = new Map(state.beers.map((b) => [b.id, b]));
    const perEntry = comp.bottles_per_entry;
    const hasPer = perEntry !== null && perEntry !== undefined;
    const isDropoff = comp.delivery_method === "dropoff";
    const box = '<span class="print-box" aria-hidden="true"></span>';
    const blank = '<span class="print-blank"></span>';
    const total = hasPer ? perEntry * entries.length : null;
    const facts = (pairs) =>
      `<dl class="print-facts">${pairs
        .filter(([, v]) => v)
        .map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
        .join("")}</dl>`;
    const checklist = (items) =>
      `<ul class="print-checklist">${items.map((t) => `<li>${box}<span>${t}</span></li>`).join("")}</ul>`;
    const noEntries = `<p class="print-empty">No beers are entered in this competition yet.</p>`;

    if (kind === "bottling") {
      const rows = entries
        .map((e) => {
          const beer = beerMap.get(e.beer_id) || {};
          const stock = beer.bottles_left === null || beer.bottles_left === undefined ? "—" : String(beer.bottles_left);
          return `<tr><td class="print-check">${box}</td><td><strong>${escapeHtml(e.beer_name)}</strong></td>
            <td>${escapeHtml(beer.batch_number || "") || "—"}</td><td>${escapeHtml(e.bjcp_style) || "—"}</td>
            <td class="num">${hasPer ? perEntry : blank}</td><td class="num">${escapeHtml(stock)}</td></tr>`;
        })
        .join("");
      return `
        <h1>Bottling list</h1>
        <h2>${escapeHtml(comp.name)}</h2>
        ${facts([
          ["Package/Bottle by", formatDate(comp.prep_date)],
          [isDropoff ? "Drop off by" : "Ship by", formatDate(comp.target_ship_date)],
          [isDropoff ? "Drop-off deadline" : "Shipping deadline", formatDate(comp.shipping_deadline)],
          ["Bottles per entry", hasPer ? String(perEntry) : "not set"],
        ])}
        ${
          entries.length
            ? `<table class="print-table">
                <thead><tr><th></th><th>Beer</th><th>Batch</th><th>Style</th><th class="num">Bottles</th><th class="num">In stock</th></tr></thead>
                <tbody>${rows}</tbody>
                <tfoot><tr><td></td><td colspan="3">Total: ${entries.length} beer${entries.length === 1 ? "" : "s"}</td>
                  <td class="num">${total === null ? blank : total}</td><td></td></tr></tfoot>
              </table>`
            : noEntries
        }
        ${checklist([
          "Bottles cleaned and sanitized",
          "Caps or closures ready, no printing or markings on bottles and caps",
          "Bottles filled and capped",
          "Packaged count updated on each beer in the tracker",
        ])}
        <div class="print-notes"><strong>Notes</strong></div>`;
    }

    const brewer = state.profile || {};
    const rows = entries
      .map(
        (e) => `<tr><td class="print-check">${box}</td><td><strong>${escapeHtml(e.beer_name)}</strong></td>
          <td>${escapeHtml(e.bjcp_style) || "—"}</td><td class="num">${hasPer ? perEntry : blank}</td>
          <td class="print-check">${box}</td></tr>`
      )
      .join("");
    const steps = [
      "Entry labels or bottle ID forms printed and attached",
      `Fees paid${comp.paid ? " (marked Paid)" : ""}`,
      "Each bottle wrapped and bagged",
    ];
    if (!isDropoff) {
      steps.push("Box padded, sealed and marked fragile");
      steps.push(`Shipping label on the box`);
      steps.push(`Tracking number ${blank}`);
    }
    steps.push(`Mark Shipped in the tracker`);
    return `
      <h1>${isDropoff ? "Drop-off list" : "Packing list"}</h1>
      <h2>${escapeHtml(comp.name)}</h2>
      ${facts([
        ["Delivery", formatDeliveryMethod(comp.delivery_method)],
        [isDropoff ? "Drop off by" : "Ship by", formatDate(comp.target_ship_date)],
        [isDropoff ? "Drop-off deadline" : "Shipping deadline", formatDate(comp.shipping_deadline)],
        ["Judging", comp.judging_date ? formatDate(comp.judging_date) : ""],
        ["Organizer", comp.organizer || ""],
        ["Location", comp.location || ""],
        ["Entered", comp.entered ? "Yes" : "Not yet"],
        ["Paid", comp.paid ? "Yes" : "Not yet"],
      ])}
      ${
        entries.length
          ? `<table class="print-table">
              <thead><tr><th>Packed</th><th>Beer</th><th>Style</th><th class="num">Bottles</th><th>Labeled</th></tr></thead>
              <tbody>${rows}</tbody>
              <tfoot><tr><td></td><td colspan="2">Total: ${entries.length} entr${entries.length === 1 ? "y" : "ies"}</td>
                <td class="num">${total === null ? blank : total}</td><td></td></tr></tfoot>
            </table>`
          : noEntries
      }
      ${checklist(steps)}
      ${
        brewer.name || brewer.address
          ? `<div class="print-from"><strong>From</strong><div>${escapeHtml(brewer.name || "")}</div>
              <div class="print-pre">${escapeHtml(brewer.address || "")}</div></div>`
          : ""
      }
      ${comp.notes ? `<div class="print-from"><strong>Competition notes</strong><div class="print-pre">${escapeHtml(comp.notes)}</div></div>` : ""}`;
  }

  function showPrintSheet(title, html, fromPicker) {
    els.printModalTitle.textContent = title;
    els.printBody.innerHTML = html;
    els.printBody.classList.remove("hidden");
    els.printPicker.classList.add("hidden");
    els.printBack.classList.toggle("hidden", !fromPicker);
    els.btnPrintList.classList.remove("hidden");
    openModal(els.printModal);
  }

  function openPrintList(kind, compId) {
    const comp = state.competitions.find((c) => c.id === compId);
    if (!comp) return;
    showPrintSheet(kind === "bottling" ? "Bottling List" : "Packing List", printListHtml(kind, comp), false);
  }

  // ---- Lists across competitions (Beers tab) ----
  // Competitions still to ship that have beers entered.
  function printableComps() {
    return state.competitions
      .filter((c) => !c.archived && !["Shipped", "Judged"].includes(c.status))
      .filter((c) => state.entries.some((e) => e.competition_id === c.id && !["Shipped", "Judged"].includes(e.entry_status)))
      .sort((a, b) => String(a.target_ship_date || a.shipping_deadline).localeCompare(String(b.target_ship_date || b.shipping_deadline)));
  }

  function openPrintPicker() {
    const comps = printableComps();
    const row = (c) => `
      <label class="print-pick">
        <input type="checkbox" value="${c.id}" ${c.entered || c.paid ? "checked" : ""} />
        <span><strong>${escapeHtml(c.name)}</strong>
          <span class="muted-small"> · ship by ${escapeHtml(formatDate(c.target_ship_date))} · ${c.entry_count} beer${c.entry_count === 1 ? "" : "s"}</span></span>
        ${c.entered ? '<span class="badge badge-shipped">Entered</span>' : ""}
        ${c.paid ? '<span class="badge badge-judged">Paid</span>' : ""}
      </label>`;
    const marked = comps.filter((c) => c.entered || c.paid);
    const others = comps.filter((c) => !(c.entered || c.paid));
    els.printPicker.innerHTML = comps.length
      ? `<p class="muted-small">Choose the competitions to include. Ones marked Entered or Paid are ticked for you.
           Shipped and judged competitions are left out.</p>
         ${marked.length ? `<h3 class="backup-section">Entered or paid</h3>${marked.map(row).join("")}` : ""}
         ${others.length ? `<h3 class="backup-section">Not marked entered or paid</h3>${others.map(row).join("")}` : ""}
         <div class="modal-footer">
           <button class="btn btn-secondary" type="button" data-print-all="bottling">Bottling List</button>
           <button class="btn btn-primary" type="button" data-print-all="shipping">Shipping List</button>
         </div>`
      : `<p class="muted-small">No competitions are waiting to ship with beers entered.</p>`;
    els.printModalTitle.textContent = "Print Lists";
    els.printPicker.classList.remove("hidden");
    els.printBody.classList.add("hidden");
    els.printBack.classList.add("hidden");
    els.btnPrintList.classList.add("hidden");
    openModal(els.printModal);
  }

  function allListsHtml(kind, compIds) {
    const comps = printableComps().filter((c) => compIds.includes(c.id));
    const compMap = new Map(comps.map((c) => [c.id, c]));
    const beerMap = new Map(state.beers.map((b) => [b.id, b]));
    const entries = state.entries.filter(
      (e) => compMap.has(e.competition_id) && !["Shipped", "Judged"].includes(e.entry_status)
    );
    const box = '<span class="print-box" aria-hidden="true"></span>';
    const blank = '<span class="print-blank"></span>';
    const per = (c) => (c.bottles_per_entry === null || c.bottles_per_entry === undefined ? null : c.bottles_per_entry);
    const qty = (n, unknown) => (unknown ? (n ? `${n}+?` : "?") : String(n));
    const compNames = `<p class="print-sub">${comps.map((c) => escapeHtml(c.name)).join(" · ")}</p>`;

    if (kind === "bottling") {
      const byBeer = new Map();
      for (const e of entries) {
        const key = e.beer_id ?? `e${e.id}`;
        if (!byBeer.has(key)) byBeer.set(key, { beer: beerMap.get(e.beer_id) || { name: e.beer_name, bjcp_style: e.bjcp_style }, list: [] });
        byBeer.get(key).list.push(compMap.get(e.competition_id));
      }
      const groups = [...byBeer.values()].map((g) => {
        const unknown = g.list.some((c) => per(c) === null);
        const needed = g.list.reduce((a, c) => a + (per(c) || 0), 0);
        const by = g.list.map((c) => c.prep_date).filter(Boolean).sort()[0] || "";
        const stock = g.beer.bottles_left;
        const hasStock = stock !== null && stock !== undefined;
        return { ...g, unknown, needed, by, stock, hasStock, toFill: hasStock ? Math.max(0, needed - stock) : needed };
      });
      groups.sort((a, b) => (a.by || "9999").localeCompare(b.by || "9999") || String(a.beer.name).localeCompare(String(b.beer.name)));
      const totalNeeded = groups.reduce((a, g) => a + g.needed, 0);
      const totalFill = groups.reduce((a, g) => a + g.toFill, 0);
      const anyUnknown = groups.some((g) => g.unknown);
      const rows = groups
        .map(
          (g) => `<tr><td class="print-check">${box}</td>
            <td><strong>${escapeHtml(g.beer.name)}</strong><div class="print-small">${escapeHtml(g.beer.bjcp_style || "")}</div></td>
            <td>${escapeHtml(g.beer.batch_number || "") || "—"}</td>
            <td>${escapeHtml(formatDate(g.by))}</td>
            <td class="print-small">${g.list.map((c) => `${escapeHtml(c.name)} (${per(c) ?? "?"})`).join("<br>")}</td>
            <td class="num">${qty(g.needed, g.unknown)}</td>
            <td class="num">${g.hasStock ? g.stock : "—"}</td>
            <td class="num"><strong>${qty(g.toFill, g.unknown)}</strong></td></tr>`
        )
        .join("");
      return `
        <h1>Bottling list: all beers</h1>
        ${compNames}
        ${
          groups.length
            ? `<table class="print-table">
                <thead><tr><th></th><th>Beer</th><th>Batch</th><th>Bottle by</th><th>Competitions (bottles)</th>
                  <th class="num">Needed</th><th class="num">In stock</th><th class="num">To fill</th></tr></thead>
                <tbody>${rows}</tbody>
                <tfoot><tr><td></td><td colspan="4">Total: ${groups.length} beer${groups.length === 1 ? "" : "s"}</td>
                  <td class="num">${qty(totalNeeded, anyUnknown)}</td><td></td><td class="num">${qty(totalFill, anyUnknown)}</td></tr></tfoot>
              </table>
              <p class="print-small">Needed adds up Bottles Required for each competition. To fill is what's needed less the bottles in stock.
                ${anyUnknown ? "? means a competition has no Bottles Required set." : ""}</p>`
            : `<p class="print-empty">No beers left to bottle for these competitions.</p>`
        }
        <div class="print-notes"><strong>Notes</strong></div>`;
    }

    let grand = 0;
    let anyUnknown = false;
    const sections = comps
      .map((c) => {
        const list = entries
          .filter((e) => e.competition_id === c.id)
          .sort((a, b) => String(a.beer_name).localeCompare(String(b.beer_name)));
        if (!list.length) return "";
        const n = per(c);
        if (n === null) anyUnknown = true;
        grand += (n || 0) * list.length;
        const isDropoff = c.delivery_method === "dropoff";
        const rows = list
          .map((e) => {
            const beer = beerMap.get(e.beer_id) || {};
            const boxes = n === null ? blank : `<span class="print-boxes">${box.repeat(n)}</span>`;
            return `<tr><td><strong>${escapeHtml(e.beer_name)}</strong></td>
              <td>${escapeHtml(beer.batch_number || "") || "—"}</td>
              <td>${escapeHtml(e.bjcp_style) || "—"}</td>
              <td class="num">${n ?? "?"}</td><td>${boxes}</td></tr>`;
          })
          .join("");
        return `
          <section class="print-section">
            <h2>${escapeHtml(c.name)}</h2>
            <p class="print-sub">${isDropoff ? "Drop off" : "Ship"} by ${escapeHtml(formatDate(c.target_ship_date))}
              · deadline ${escapeHtml(formatDate(c.shipping_deadline))} · ${escapeHtml(formatDeliveryMethod(c.delivery_method))}
              · ${c.entered ? "entered" : "not entered"}, ${c.paid ? "paid" : "not paid"}</p>
            <table class="print-table">
              <thead><tr><th>Beer</th><th>Batch</th><th>Style</th><th class="num">Bottles</th><th>Packed (one box per bottle)</th></tr></thead>
              <tbody>${rows}</tbody>
              <tfoot><tr><td colspan="3">${list.length} entr${list.length === 1 ? "y" : "ies"}</td>
                <td class="num">${n === null ? "?" : n * list.length}</td><td></td></tr></tfoot>
            </table>
            ${isDropoff ? "" : `<p class="print-small">${box} Box sealed &nbsp; Tracking number ${blank}</p>`}
          </section>`;
      })
      .join("");
    return `
      <h1>Shipping list: all bottles</h1>
      <p class="print-sub">${comps.length} competition${comps.length === 1 ? "" : "s"} · ${qty(grand, anyUnknown)} bottles in all</p>
      ${sections || `<p class="print-empty">Nothing left to ship for these competitions.</p>`}`;
  }

  // ---- "More" menu on competition cards ----
  function closeMenus(except = null) {
    for (const menu of document.querySelectorAll(".menu:not(.hidden)")) {
      if (menu === except) continue;
      menu.classList.add("hidden");
      const btn = menu.parentElement.querySelector(".menu-btn");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  }

  function toggleMenu(btn) {
    const menu = btn.parentElement.querySelector(".menu");
    const opening = menu.classList.contains("hidden");
    closeMenus(menu);
    if (!opening) {
      menu.classList.add("hidden");
      btn.setAttribute("aria-expanded", "false");
      return;
    }
    // Fixed position, so the card's rounded clipping can't cut the menu off.
    menu.classList.remove("hidden");
    btn.setAttribute("aria-expanded", "true");
    const r = btn.getBoundingClientRect();
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    const left = Math.max(8, Math.min(r.right - mw, window.innerWidth - mw - 8));
    const below = r.bottom + 4;
    const top = below + mh > window.innerHeight - 8 && r.top - mh - 4 > 8 ? r.top - mh - 4 : below;
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    const first = menu.querySelector(".menu-item");
    if (first) first.focus();
  }

  function bindEvents() {
    // Theme init & toggle
    const savedTheme = localStorage.getItem("hb_theme") || "dark";
    if (savedTheme === "light") document.documentElement.setAttribute("data-theme", "light");
    document.getElementById("btnTheme").addEventListener("click", () => {
      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      if (isLight) {
        document.documentElement.removeAttribute("data-theme");
        localStorage.setItem("hb_theme", "dark");
      } else {
        document.documentElement.setAttribute("data-theme", "light");
        localStorage.setItem("hb_theme", "light");
      }
    });

    document.getElementById("btnAddCompetition").addEventListener("click", () => openCompetitionModal());
    els.btnImportComp.addEventListener("click", importCompetition);
    els.compImportUrl.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault(); // Enter imports instead of submitting the form
      importCompetition();
    });
    els.compDeliveryMethod.addEventListener("change", syncImportedDeadline);
    document.getElementById("btnAddBeer").addEventListener("click", () => openBeerModal());
    els.entryBeer.addEventListener("change", fillEntryBeerFields);
    els.addBeersAllBtn.addEventListener("click", () => {
      const boxes = addBeersOpenBoxes();
      const check = !boxes.every((b) => b.checked);
      for (const box of boxes) box.checked = check;
      syncAddBeersAllBtn();
    });
    els.addBeersChecks.addEventListener("change", syncAddBeersAllBtn);
    els.addBeersNewBtn.addEventListener("click", () => {
      const compId = Number(els.addBeersCompId.value);
      closeModal(els.addBeersModal);
      openBeerModal(null, compId);
    });

    els.beerForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFormOnce(els.beerForm, saveBeerForm);
    });

    async function saveBeerForm() {
      const id = els.beerId.value;
      const compIds = [...els.beerCompChecks.querySelectorAll("input:checked:not(:disabled)")].map((i) =>
        Number(i.value)
      );
      const payload = {
        name: els.beerName.value,
        bjcp_style: els.beerStyle.value,
        batch_notes: els.beerBatchNotes.value,
        status: els.beerStatus.value,
        batch_number: els.beerBatchNumber.value,
        bottles_packaged: numOrNull(els.beerBottles.value),
        ready_days: numOrNull(els.beerReadyDays.value),
      };
      if (payload.status === "Packaged" && payload.bottles_packaged === null) {
        const answer = window.prompt("How many bottles did you package? (Leave blank to skip)", "");
        if (answer !== null && answer.trim() !== "" && !Number.isNaN(Number(answer))) {
          payload.bottles_packaged = Math.max(0, Math.round(Number(answer)));
          els.beerBottles.value = String(payload.bottles_packaged);
        }
      }
      try {
        if (id) {
          await apiRequest(`/api/beers/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          for (const compId of compIds) {
            await apiRequest(`/api/competitions/${compId}/entries`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ beer_ids: [Number(id)] }),
            });
          }
        } else {
          const beer = await apiRequest("/api/beers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...payload, competition_ids: compIds }),
          });
          // Saved: a retry after an error must update this beer, not add a second one.
          els.beerId.value = String(beer.id);
        }
        closeModal(els.beerModal);
        await loadDashboard();
        const added = compIds.length ? ` and entered in ${compIds.length} competition${compIds.length === 1 ? "" : "s"}` : "";
        showToast(`${id ? "Beer updated" : "Beer added"}${added}.`);
      } catch (err) {
        await loadDashboard().catch(() => {});
        showToast(err.message, true);
      }
    }

    els.beerDeleteBtn.addEventListener("click", async () => {
      const id = els.beerId.value;
      const beer = state.beers.find((b) => String(b.id) === id);
      const n = beer ? (beer.entries || []).length : 0;
      const msg = n
        ? `Delete ${beer.name}? It is entered in ${n} competition${n === 1 ? "" : "s"}. Those entries, with their scores, places and score sheets, are deleted too.`
        : "Delete this beer?";
      if (!id || !window.confirm(msg)) return;
      try {
        await apiRequest(`/api/beers/${id}?force=1`, { method: "DELETE" });
        closeModal(els.beerModal);
        await loadDashboard();
        showToast("Beer deleted.");
      } catch (err) {
        showToast(err.message, true);
      }
    });

    els.addBeersForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFormOnce(els.addBeersForm, async () => {
        const compId = els.addBeersCompId.value;
        const beerIds = [...els.addBeersChecks.querySelectorAll("input:checked:not(:disabled)")].map((i) =>
          Number(i.value)
        );
        if (!beerIds.length) {
          closeModal(els.addBeersModal);
          return;
        }
        try {
          const res = await apiRequest(`/api/competitions/${compId}/entries`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ beer_ids: beerIds }),
          });
          closeModal(els.addBeersModal);
          await loadDashboard();
          const n = res.added_entry_ids.length;
          showToast(`Added ${n} beer${n === 1 ? "" : "s"}.`);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
    document.getElementById("btnBackup").addEventListener("click", () => {
      els.icsUrl.textContent = new URL("/api/calendar.ics", window.location.href).href;
      openModal(els.backupModal);
    });
    els.btnCopyIcs.addEventListener("click", () => copyText(els.icsUrl.textContent, "Calendar link copied."));

    // Restore from a backup
    els.restoreFile.addEventListener("change", () => {
      const file = els.restoreFile.files[0];
      els.restoreFileName.textContent = file ? `Chosen: ${file.name} (${formatBytes(file.size)})` : "";
      els.btnRestore.disabled = !file;
    });
    els.btnRestore.addEventListener("click", async () => {
      const file = els.restoreFile.files[0];
      if (!file) return;
      const ok = window.confirm(
        `Restore from ${file.name}?\n\nEverything in the tracker now is replaced by what is in this backup. ` +
          "A copy of your current data is saved first in the data folder."
      );
      if (!ok) return;
      const form = new FormData();
      form.append("file", file);
      els.btnRestore.disabled = true;
      els.btnRestore.textContent = "Restoring…";
      try {
        const res = await apiRequest("/api/restore", { method: "POST", body: form });
        closeModal(els.backupModal);
        await loadDashboard();
        const sheets = res.score_sheet_files ? `, ${res.score_sheet_files} score sheet files` : "";
        showToast(
          `Restored ${res.competitions} competitions, ${res.beers} beers and ${res.entries} entries${sheets}.` +
            (res.previous_copy ? ` Old data saved as ${res.previous_copy}.` : "")
        );
      } catch (err) {
        showToast(`Restore failed: ${err.message}`, true);
      } finally {
        els.btnRestore.textContent = "Restore";
        els.restoreFile.value = "";
        els.restoreFileName.textContent = "";
        els.btnRestore.disabled = true;
      }
    });

    // Printable lists
    els.printPicker.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-print-all]");
      if (!btn) return;
      const ids = [...els.printPicker.querySelectorAll("input:checked")].map((i) => Number(i.value));
      if (!ids.length) {
        showToast("Tick at least one competition.", true);
        return;
      }
      const kind = btn.getAttribute("data-print-all");
      showPrintSheet(kind === "bottling" ? "Bottling List" : "Shipping List", allListsHtml(kind, ids), true);
    });
    els.btnPrintBack.addEventListener("click", () => {
      els.printPicker.classList.remove("hidden");
      els.printBody.classList.add("hidden");
      els.printBack.classList.add("hidden");
      els.btnPrintList.classList.add("hidden");
      els.printModalTitle.textContent = "Print Lists";
    });
    els.btnPrintList.addEventListener("click", () => {
      document.body.classList.add("printing");
      window.print();
    });
    window.addEventListener("afterprint", () => document.body.classList.remove("printing"));

    // Cost spoilers: a click (or Enter/Space) on any cost shows or hides them all. Capture
    // phase, so a cost inside a button (a reminder chip) doesn't also trigger the button.
    setCostsShown(false);
    const toggleCosts = (e) => {
      if (!e.target.closest || !e.target.closest(".cost-spoiler")) return;
      if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
      setCostsShown(document.body.classList.contains("costs-hidden"));
    };
    document.addEventListener("click", toggleCosts, true);
    document.addEventListener("keydown", toggleCosts, true);

    // Close an open "More" menu on an outside click, Escape, scroll or resize.
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".menu-wrap")) closeMenus();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMenus();
    });
    window.addEventListener("scroll", () => closeMenus(), { passive: true });
    window.addEventListener("resize", () => closeMenus());

    // Category and BOS place choices
    // Honorable mentions are only a Best of Show placing.
    els.entryCategoryPlace.innerHTML = ["None", ...MEDALS].map((pl) => `<option value="${pl}">${pl}</option>`).join("");
    els.entryBosPlace.innerHTML = PLACES.filter((pl) => pl !== "HM").map((pl) => `<option value="${pl}">${pl}</option>`).join("");

    // Judge score sheets in the entry form
    els.btnAddJudge.addEventListener("click", () => {
      state.editingJudges.push({ judge_name: "" });
      renderJudgeRows();
      const inputs = els.judgeRows.querySelectorAll('[data-judge-field="judge_name"]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    });
    els.judgeRows.addEventListener("input", (e) => {
      const input = e.target.closest("[data-judge-field]");
      if (!input) return;
      const row = input.closest("[data-judge-index]");
      const j = state.editingJudges[Number(row.getAttribute("data-judge-index"))];
      if (!j) return;
      j[input.getAttribute("data-judge-field")] = input.value;
      if (input.getAttribute("data-judge-field") !== "total") {
        const box = row.querySelector('[data-judge-field="total"]');
        const fromSections = judgeHasSections(j);
        box.disabled = fromSections;
        box.title = fromSections ? "Worked out from the sections" : "";
        box.value = fromSections ? String(judgeTotal(j)) : (j.total ?? "");
      }
      updateJudgeAvg();
    });
    els.judgeRows.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-judge-remove]");
      if (!btn) return;
      state.editingJudges.splice(Number(btn.getAttribute("data-judge-remove")), 1);
      renderJudgeRows();
    });
    els.btnUseJudgeAvg.addEventListener("click", () => {
      els.entryScore.value = els.btnUseJudgeAvg.dataset.avg || "";
      updateJudgeAvg();
    });
    els.entryScore.addEventListener("input", updateJudgeAvg);
    els.beerStyle.addEventListener("input", () => updateBeerPlanHint(null));

    // Brewer profile
    const profileFields = {
      name: "profName", email: "profEmail", phone: "profPhone", address: "profAddress", clubs: "profClubs",
      circuits: "profCircuits", aha_number: "profAha", bjcp_id: "profBjcp", mhp_number: "profMhp",
    };
    document.getElementById("btnProfile").addEventListener("click", () => {
      for (const [key, id] of Object.entries(profileFields)) {
        document.getElementById(id).value = state.profile[key] || "";
      }
      openModal(els.profileModal);
    });
    els.profileForm.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-copy]");
      if (!btn) return;
      e.preventDefault();
      const value = document.getElementById(btn.getAttribute("data-copy")).value;
      if (value) copyText(value, "Copied.");
    });
    els.profileForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFormOnce(els.profileForm, async () => {
        const payload = Object.fromEntries(
          Object.entries(profileFields).map(([key, id]) => [key, document.getElementById(id).value])
        );
        try {
          state.profile = await apiRequest("/api/profile", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          closeModal(els.profileModal);
          showToast("Profile saved.");
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeModal(document.getElementById(btn.getAttribute("data-close-modal")));
      });
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });

    els.tabCompetitions.addEventListener("click", () => setView("competitions"));
    els.tabCalendar.addEventListener("click", () => setView("calendar"));
    els.tabBeers.addEventListener("click", () => setView("beers"));
    els.tabEntries.addEventListener("click", () => setView("entries"));
    els.tabResults.addEventListener("click", () => setView("results"));
    els.tabMhp.addEventListener("click", () => setView("mhp"));

    els.filterSearch.addEventListener("input", (e) => {
      state.filters.search = e.target.value.trim();
      renderAll();
    });
    els.mainContent.addEventListener("change", (e) => {
      const limitRadio = e.target.closest('input[data-action="results-limit"]');
      if (limitRadio) {
        resultsLimit = Number(limitRadio.value);
        saveStored(RESULTS_LIMIT_KEY, resultsLimit);
        renderAll();
        return;
      }
      const yearSelect = e.target.closest('select[data-action="results-year"]');
      if (yearSelect) {
        resultsYear = yearSelect.value;
        saveStored(RESULTS_YEAR_KEY, resultsYear);
        renderAll();
        return;
      }
      const rankSelect = e.target.closest('select[data-action="results-rank"]');
      if (rankSelect) {
        resultsRank = rankSelect.value;
        saveStored(RESULTS_RANK_KEY, resultsRank);
        renderAll();
        return;
      }
      const select = e.target.closest('select[data-action="results-breakdown"]');
      if (!select) return;
      resultsBreakdown = select.value;
      saveStored(BREAKDOWN_KEY, resultsBreakdown);
      renderAll();
    });
    els.filterCompStatus.addEventListener("change", (e) => {
      state.filters.compStatus = e.target.value;
      renderAll();
    });
    els.filterEntryStatus.addEventListener("change", (e) => {
      state.filters.entryStatus = e.target.value;
      renderAll();
    });
    els.filterAward.addEventListener("change", (e) => {
      state.filters.award = e.target.value;
      renderAll();
    });
    els.sortBy.addEventListener("change", (e) => {
      state.filters.sortBy = e.target.value;
      renderAll();
    });
    els.btnClearFilters.addEventListener("click", () => {
      state.filters.search = "";
      state.filters.compStatus = "";
      state.filters.entryStatus = "";
      state.filters.award = "";
      els.filterSearch.value = "";
      els.filterCompStatus.value = "";
      els.filterEntryStatus.value = "";
      els.filterAward.value = "";
      renderAll();
    });

    els.reminderBanner.addEventListener("click", async (e) => {
      const follow = e.target.closest("[data-followup]");
      if (follow) {
        const compId = Number(follow.getAttribute("data-comp-id"));
        const what = follow.getAttribute("data-followup");
        try {
          if (what === "delete") {
            if (!window.confirm("Delete this competition with its entries, scores and score sheets? Your beers stay saved.")) return;
            await apiRequest(`/api/competitions/${compId}`, { method: "DELETE" });
            showToast("Competition deleted.");
          } else {
            const withBeers = await setCompetitionStatus(compId, what);
            const beers = withBeers ? " with its beers" : "";
            showToast(what === "judged" ? `Marked judged${beers}. Add scores when you have them.` : `Marked shipped${beers}.`);
          }
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
        return;
      }
      const compChip = e.target.closest("[data-focus-comp]");
      if (compChip) {
        state.focusCompId = Number(compChip.getAttribute("data-focus-comp"));
        setView("competitions");
        return;
      }
      const beerChip = e.target.closest("[data-focus-beer]");
      if (beerChip) {
        state.focusBeerId = Number(beerChip.getAttribute("data-focus-beer"));
        setView("beers");
        return;
      }
      const chip = e.target.closest("[data-filter-status]");
      if (!chip) return;
      state.filters.compStatus = chip.getAttribute("data-filter-status");
      els.filterCompStatus.value = state.filters.compStatus;
      setView("competitions");
    });

    [els.compShipDeadline, els.compPrepDays, els.compShipDays].forEach((input) => {
      input.addEventListener("input", updateSchedulePreview);
    });
    [els.compJudging, els.compJudgingOnly].forEach((box) => box.addEventListener("change", syncJudgingForm));
    els.btnAddJudgingDay.addEventListener("click", () => addJudgingDayInput().focus());

    els.compForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFormOnce(els.compForm, saveCompetitionForm);
    });

    async function saveCompetitionForm() {
      const id = els.compId.value;
      const payload = {
        name: els.compName.value,
        organizer: els.compOrganizer.value,
        location: els.compLocation.value,
        website_url: els.compWebsite.value,
        shipping_deadline: els.compShipDeadline.value,
        judging_date: els.compJudgingDate.value,
        prep_lead_days: Number(els.compPrepDays.value),
        ship_lead_days: Number(els.compShipDays.value),
        delivery_method: els.compDeliveryMethod.value,
        manual_status: els.compManualStatus.value,
        notes: els.compNotes.value,
        entered: els.compEntered.checked,
        paid: els.compPaid.checked,
        entry_fee: numOrNull(els.compEntryFee.value),
        bottles_per_entry: numOrNull(els.compBottles.value),
        shipping_cost: numOrNull(els.compShippingCost.value),
        judging: els.compJudging.checked,
        judging_only: els.compJudgingOnly.checked,
        my_judging_dates: els.compJudging.checked ? judgingDayValues() : [],
      };
      if (payload.judging_only) payload.shipping_deadline = "";
      try {
        if (id) {
          await apiRequest(`/api/competitions/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          showToast("Competition updated.");
        } else {
          await apiRequest("/api/competitions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          showToast("Competition added.");
        }
        closeModal(els.compModal);
        await loadDashboard();
      } catch (err) {
        showToast(err.message, true);
      }
    }

    els.entryForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFormOnce(els.entryForm, saveEntryForm);
    });

    async function saveEntryForm() {
      const id = els.entryId.value;
      const beerChoice = els.entryBeer.value;
      const payload = {
        competition_id: Number(els.entryCompetition.value),
        beer_name: els.entryBeerName.value,
        bjcp_style: els.entryStyle.value,
        beer_status: els.entryBeerStatus.value,
        entry_status: els.entryCompStatus.value || els.entryBeerStatus.value,
        score: els.entryScore.value === "" ? null : Number(els.entryScore.value),
        category_place: els.entryCategoryPlace.value,
        bos_place: els.entryBosPlace.value,
        batch_notes: els.entryBatchNotes.value,
        judge_notes: els.entryJudgeNotes.value,
        judge_scores: (state.editingJudges || [])
          .filter((j) => j.judge_name || judgeTotal(j) !== null)
          .map((j) => ({
            judge_name: j.judge_name || "",
            ...Object.fromEntries(SECTIONS.map((sec) => [sec.key, numOrNull(j[sec.key])])),
            // Sent only for a sheet kept without sections; with sections they decide the total.
            total: judgeHasSections(j) ? null : numOrNull(j.total),
          })),
      };
      try {
        if (beerChoice !== "new") {
          payload.beer_id = Number(beerChoice);
          const beer = state.beers.find((b) => b.id === payload.beer_id);
          const fields = {
            name: els.entryBeerName.value.trim(),
            bjcp_style: els.entryStyle.value.trim(),
            batch_notes: els.entryBatchNotes.value.trim(),
          };
          if (
            beer &&
            (beer.name !== fields.name ||
              beer.bjcp_style !== fields.bjcp_style ||
              beer.batch_notes !== fields.batch_notes)
          ) {
            await apiRequest(`/api/beers/${beer.id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(fields),
            });
            Object.assign(beer, fields);
          }
        }
        let savedEntry;
        if (id) {
          savedEntry = await apiRequest(`/api/entries/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        } else {
          savedEntry = await apiRequest("/api/entries", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        }
        // The entry now exists, so a retry after a failed upload must update it
        // rather than create a second copy.
        els.entryId.value = String(savedEntry.id);
        els.entryModalTitle.textContent = "Edit Beer Entry";
        if (beerChoice === "new" && savedEntry.beer_id) {
          const opt = document.createElement("option");
          opt.value = String(savedEntry.beer_id);
          opt.textContent = savedEntry.beer_name;
          els.entryBeer.appendChild(opt);
          els.entryBeer.value = opt.value;
        }
        if (els.entrySheetFiles.files.length) {
          try {
            await uploadFilesToEntry(savedEntry.id, els.entrySheetFiles.files);
          } catch (err) {
            await loadDashboard().catch(() => {});
            showToast(`Entry saved, but the score sheet upload failed: ${err.message}`, true);
            return;
          }
        }
        closeModal(els.entryModal);
        await loadDashboard();
        showToast(id ? "Entry updated." : "Entry added.");
      } catch (err) {
        showToast(err.message, true);
      }
    }

    els.entryExistingSheets.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const sheetId = btn.getAttribute("data-sheet-id");
      if (action === "preview-sheet") openPreviewModal(sheetId);
      if (action === "delete-sheet") {
        try {
          await handleDeleteSheet(sheetId);
        } catch (err) {
          showToast(err.message, true);
        }
      }
    });

    els.previewDeleteBtn.addEventListener("click", async () => {
      if (!state.previewSheetId) return;
      try {
        await handleDeleteSheet(state.previewSheetId);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    els.quickSheetInput.addEventListener("change", async () => {
      const entryId = state.quickUploadEntryId;
      const files = els.quickSheetInput.files;
      if (!entryId || !files || !files.length) return;
      try {
        await uploadFilesToEntry(entryId, files);
        await loadDashboard();
        showToast("Score sheet uploaded.");
      } catch (err) {
        showToast(err.message, true);
      } finally {
        els.quickSheetInput.value = "";
        state.quickUploadEntryId = null;
      }
    });

    els.mainContent.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const compId = Number(btn.getAttribute("data-comp-id"));
      const entryId = Number(btn.getAttribute("data-entry-id"));
      const sheetId = Number(btn.getAttribute("data-sheet-id"));
      if (action !== "toggle-menu") closeMenus();

      try {
        if (action === "cal-prev") {
          shiftCalendarMonth(-1);
        } else if (action === "cal-next") {
          shiftCalendarMonth(1);
        } else if (action === "cal-today") {
          state.calendarMonth = "";
          renderAll();
        } else if (action === "toggle-menu") {
          toggleMenu(btn);
          return;
        } else if (action === "print-all-lists") {
          openPrintPicker();
        } else if (action === "print-list") {
          closeMenus();
          openPrintList(btn.getAttribute("data-list"), compId);
        } else if (action === "toggle-comp") {
          setCompCollapsed(compId, !isCompCollapsed(compId));
        } else if (action === "delete-all-beers") {
          const n = state.beers.length;
          if (!n) return;
          const entries = state.entries.length;
          const ok = window.confirm(
            `Delete all ${n} beer${n === 1 ? "" : "s"}?` +
              (entries ? `\n\nThis also deletes all ${entries} competition entr${entries === 1 ? "y" : "ies"} with their scores, places and score sheets. ` : "\n\n") +
              "Your competitions stay. This can't be undone."
          );
          if (!ok) return;
          const res = await apiRequest("/api/beers", { method: "DELETE" });
          await loadDashboard();
          showToast(`Deleted ${res.deleted_beers} beer${res.deleted_beers === 1 ? "" : "s"}.`);
        } else if (action === "toggle-flag") {
          const comp = state.competitions.find((c) => c.id === compId);
          const flag = btn.getAttribute("data-flag");
          if (!comp) return;
          await apiRequest(`/api/competitions/${compId}/flags`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ [flag]: !comp[flag] }),
          });
          await loadDashboard();
        } else if (action === "open-beer") {
          state.focusBeerId = Number(btn.getAttribute("data-beer-id"));
          setView("beers");
        } else if (action === "open-comp") {
          state.focusCompId = compId;
          setView("competitions");
        } else if (action === "edit-comp") {
          const comp = state.competitions.find((c) => c.id === compId);
          if (comp) openCompetitionModal(comp);
        } else if (action === "delete-comp") {
          if (!window.confirm("Delete this competition with its entries, scores and score sheets? Your beers stay saved.")) return;
          await apiRequest(`/api/competitions/${compId}`, { method: "DELETE" });
          await loadDashboard();
          showToast("Competition deleted.");
        } else if (action === "set-comp-status") {
          const status = btn.getAttribute("data-status");
          const withBeers = await setCompetitionStatus(compId, status);
          await loadDashboard();
          showToast(withBeers ? "Competition and its beers updated." : "Competition status updated.");
        } else if (action === "add-entry-for-comp") {
          openEntryModal(null, compId);
        } else if (action === "remove-all-entries") {
          const comp = state.competitions.find((c) => c.id === compId);
          const compEntries = state.entries.filter((en) => en.competition_id === compId);
          if (!comp || !compEntries.length) return;
          const n = compEntries.length;
          const sheets = compEntries.reduce((sum, en) => sum + (en.score_sheets || []).length, 0);
          const sheetText = sheets ? `, and ${sheets} score sheet${sheets === 1 ? "" : "s"}` : "";
          const ok = window.confirm(
            `Remove all ${n} beer${n === 1 ? "" : "s"} from ${comp.name}?\n\n` +
              `Their status, scores, awards, judge notes${sheetText} for this competition are deleted. ` +
              "The beers stay saved."
          );
          if (!ok) return;
          const res = await apiRequest(`/api/competitions/${compId}/entries`, { method: "DELETE" });
          await loadDashboard();
          showToast(`Removed ${res.removed_entries} beer${res.removed_entries === 1 ? "" : "s"} from ${comp.name}.`);
        } else if (action === "add-beers-for-comp") {
          openAddBeersModal(compId);
        } else if (action === "add-beer") {
          openBeerModal();
        } else if (action === "toggle-show-archived") {
          showArchived = btn.checked;
          saveStored(SHOW_ARCHIVED_KEY, showArchived);
          renderAll();
        } else if (action === "toggle-show-archived-comps") {
          showArchivedComps = btn.checked;
          saveStored(SHOW_ARCHIVED_COMPS_KEY, showArchivedComps);
          renderAll();
        } else if (action === "toggle-archive-year") {
          const year = btn.getAttribute("data-year");
          if (collapsedArchiveYears.has(year)) collapsedArchiveYears.delete(year);
          else collapsedArchiveYears.add(year);
          saveStored(COLLAPSED_ARCHIVE_YEARS_KEY, [...collapsedArchiveYears]);
          renderAll();
        } else if (action === "archive-comp" || action === "unarchive-comp") {
          const archive = action === "archive-comp";
          await apiRequest(`/api/competitions/${compId}/archive`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: archive ? "archived" : "active" }),
          });
          await loadDashboard();
          showToast(archive
            ? (showArchivedComps ? "Competition archived." : "Competition archived. Tick Show archived to see it.")
            : "Competition unarchived.");
        } else if (action === "toggle-beer-group") {
          toggleBeerGroup(btn.getAttribute("data-group"));
        } else if (action === "archive-beer" || action === "unarchive-beer") {
          const beerId = Number(btn.getAttribute("data-beer-id"));
          const archive = action === "archive-beer";
          await apiRequest(`/api/beers/${beerId}/archive`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: archive ? "archived" : "active" }),
          });
          await loadDashboard();
          showToast(archive
            ? (showArchived ? "Beer archived." : "Beer archived. Tick Show archived to see it.")
            : "Beer unarchived.");
        } else if (action === "edit-beer") {
          const beerId = Number(btn.getAttribute("data-beer-id"));
          const beer = state.beers.find((b) => b.id === beerId);
          if (beer) openBeerModal(beer);
        } else if (action === "edit-entry") {
          const entry = state.entries.find((en) => en.id === entryId);
          if (entry) openEntryModal(entry);
        } else if (action === "delete-entry") {
          if (!window.confirm("Remove this beer from the competition? Its status, score, notes and score sheets for this competition are deleted. The beer stays saved.")) return;
          await apiRequest(`/api/entries/${entryId}`, { method: "DELETE" });
          await loadDashboard();
          showToast("Entry deleted.");
        } else if (action === "quick-upload") {
          state.quickUploadEntryId = entryId;
          els.quickSheetInput.click();
        } else if (action === "preview-sheet") {
          openPreviewModal(sheetId);
        } else if (action === "delete-sheet") {
          await handleDeleteSheet(sheetId);
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  bindEvents();
  loadDashboard().catch((err) => showToast(err.message, true));
  showMhpTabIfAvailable();
})();

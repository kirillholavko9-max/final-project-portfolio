(() => {
  "use strict";

  document.addEventListener("DOMContentLoaded", () => {
    setupReveal();
    setupBurger();
    setupPlayersRegistrationModal();
  });

  // ===== Reveal animation =====
  function setupReveal() {
    const els = document.querySelectorAll(".reveal");
    if (!els.length) return;

    const show = (el) => el.classList.add("is-visible");

    if (!("IntersectionObserver" in window)) {
      els.forEach(show);
      return;
    }

    const io = new IntersectionObserver(
      (entries, obs) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          show(e.target);
          obs.unobserve(e.target);
        }
      },
      { threshold: 0.12 }
    );

    els.forEach((el) => io.observe(el));
  }

  // ===== Burger menu =====
  function setupBurger() {
    const burger = document.getElementById("burger");
    const nav = document.getElementById("siteNav");
    const backdrop = document.getElementById("navBackdrop");
    if (!burger || !nav) return;

    const setOpen = (open) => {
      nav.classList.toggle("is-open", open);
      backdrop && backdrop.classList.toggle("is-open", open);
      burger.setAttribute("aria-expanded", open ? "true" : "false");
      document.body.classList.toggle("nav-open", open);
    };

    burger.addEventListener("click", () => {
      setOpen(!nav.classList.contains("is-open"));
    });

    backdrop && backdrop.addEventListener("click", () => setOpen(false));

    nav.addEventListener("click", (e) => {
      if (e.target.closest("a")) setOpen(false);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setOpen(false);
    });
  }

  // ===== Players/Registration (Supabase) =====
  function setupPlayersRegistrationModal() {
    const entriesRoot = document.getElementById("entries");
    const form = document.getElementById("regForm");
    const payBtn = document.getElementById("payBtn");
    const modal = document.getElementById("regModal");
    const closeBtn = document.getElementById("regClose");

    // если не на players.html — выходим
    if (!entriesRoot || !form || !payBtn || !modal) return;

    const nickEl = document.getElementById("nick");
    const contactEl = document.getElementById("contact");
    const ratingEl = document.getElementById("rating");
    const sectionEl = document.getElementById("section");
    const msgEl = document.getElementById("msg");

    const countEl = document.getElementById("count");
    const capEl = document.getElementById("cap");
    const cap = capEl ? (parseInt(capEl.textContent, 10) || 20) : 20;

    // --- Supabase init ---
    const SUPABASE_URL = window.SUPABASE_URL;
    const SUPABASE_KEY = window.SUPABASE_KEY;

    if (typeof supabase === "undefined" || !SUPABASE_URL || !SUPABASE_KEY) {
      console.error("Supabase is not configured. Check players.html scripts and keys.");
      if (msgEl) {
        msgEl.textContent = "Supabase is not configured. Please contact admin.";
        msgEl.className = "msg err";
      }
      return;
    }

    const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    const TABLE = "entries";

    let entries = [];

    function setMsg(text, type = "") {
      if (!msgEl) return;
      msgEl.textContent = text;
      msgEl.className = "msg" + (type ? " " + type : "");
    }

    function openModal() {
      modal.classList.add("is-open");
      modal.setAttribute("aria-hidden", "false");
      document.body.classList.add("modal-open");
      setMsg("");
      setTimeout(() => nickEl && nickEl.focus(), 0);
    }

    function closeModal() {
      modal.classList.remove("is-open");
      modal.setAttribute("aria-hidden", "true");
      document.body.classList.remove("modal-open");
    }

    payBtn.addEventListener("click", openModal);
    closeBtn && closeBtn.addEventListener("click", closeModal);

    // клик по затемнению
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });

    // ESC закрывает
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal();
    });

    function initials(name) {
      const parts = String(name).trim().split(/\s+/).filter(Boolean);
      const a = parts[0]?.[0] || "?";
      const b = parts.length > 1 ? parts[parts.length - 1][0] : "";
      return (a + b).toUpperCase();
    }

    function formatTime(ts) {
      try {
        const d = new Date(ts);
        return d.toLocaleString([], {
          year: "numeric",
          month: "short",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        });
      } catch {
        return "";
      }
    }

    async function refreshEntries(section = "Open") {
      const { data, error } = await sb
        .from(TABLE)
        .select("id,nick,contact,rating,section,created_at")
        .eq("section", section)
        .order("created_at", { ascending: false })
        .limit(200);

      if (error) {
        console.error("Supabase load error:", error);
        setMsg("Could not load entries.", "err");
        entries = [];
        renderEntries();
        return;
      }

      entries = (data || []).map((r) => ({
        id: r.id,
        nick: r.nick,
        contact: r.contact,
        rating: r.rating == null ? "" : String(r.rating),
        section: r.section || "Open",
        createdAt: r.created_at, // ISO
      }));

      renderEntries();
    }

    // submit формы
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();

      const nick = (nickEl?.value || "").trim();
      const contact = (contactEl?.value || "").trim();
      const ratingRaw = (ratingEl?.value || "").trim();
      const section = sectionEl?.value || "Open";

      // обновим список перед проверкой лимита (чтобы лимит был честный)
      await refreshEntries(section);

      if (entries.length >= cap) {
        setMsg("Sorry, the section is full.", "err");
        return;
      }
      if (nick.length < 2) {
        setMsg("Enter a nickname (min 2 chars).", "err");
        nickEl?.focus();
        return;
      }
      if (contact.length < 2) {
        setMsg("Enter a contact (Telegram/Discord/email).", "err");
        contactEl?.focus();
        return;
      }

      let rating = null;
      if (ratingRaw !== "") {
        const num = Number(ratingRaw);
        if (Number.isNaN(num) || num < 0 || num > 4000) {
          setMsg("Rating must be a number (0–4000).", "err");
          ratingEl?.focus();
          return;
        }
        rating = Math.round(num);
      }

      setMsg("Adding…");

      const { error } = await sb.from(TABLE).insert([
        {
          nick,
          contact,
          rating, // int or null
          section,
        },
      ]);

      if (error) {
        console.error("Supabase insert error:", error);
        setMsg("Error adding entry. Try again.", "err");
        return;
      }

      form.reset();
      setMsg("Entry added! ✅", "ok");
      setTimeout(closeModal, 450);

      await refreshEntries(section);
    });

    function renderEntries() {
      entriesRoot.innerHTML = "";
      if (countEl) countEl.textContent = String(entries.length);

      if (!entries.length) {
        const empty = document.createElement("div");
        empty.className = "entries-empty";
        empty.textContent = "No entries yet. Click €10 to register.";
        entriesRoot.appendChild(empty);
        return;
      }

      for (const e of entries) {
        const card = document.createElement("div");
        card.className = "entry-card";

        const av = document.createElement("div");
        av.className = "entry-avatar";
        av.textContent = initials(e.nick);

        const main = document.createElement("div");
        main.className = "entry-main";

        const top = document.createElement("div");
        top.className = "entry-top";

        const name = document.createElement("p");
        name.className = "entry-name";
        name.textContent = e.nick;

        const meta = document.createElement("div");
        meta.className = "entry-meta";

        const chipSection = document.createElement("span");
        chipSection.className = "chip";
        chipSection.textContent = e.section || "Open";
        meta.appendChild(chipSection);

        if (e.rating) {
          const chipRating = document.createElement("span");
          chipRating.className = "chip rating";
          chipRating.textContent = "ELO " + e.rating;
          meta.appendChild(chipRating);
        }

        // ❗ Удаление кнопки убрано (так безопаснее, иначе любой мог бы удалять)
        top.appendChild(name);
        top.appendChild(meta);

        const contact = document.createElement("div");
        contact.className = "entry-contact";
        contact.textContent = e.contact;

        const time = document.createElement("div");
        time.className = "entry-time";
        time.textContent = e.createdAt ? "Added: " + formatTime(e.createdAt) : "";

        main.appendChild(top);
        main.appendChild(contact);
        main.appendChild(time);

        card.appendChild(av);
        card.appendChild(main);
        entriesRoot.appendChild(card);
      }
    }

    // стартовая загрузка + автообновление
    refreshEntries("Open");
    setInterval(() => refreshEntries(sectionEl?.value || "Open"), 10000);
  }
})();

// ===== admin page (as you had it) =====
(function () {
  const loginBtn = document.getElementById("adminLoginBtn");
  const logoutBtn = document.getElementById("adminLogoutBtn");
  const refreshBtn = document.getElementById("adminRefreshBtn");
  const stateEl = document.getElementById("adminState");
  const tableWrap = document.getElementById("adminTableWrap");
  const tbody = document.getElementById("adminTbody");

  // Not on admin page
  if (!loginBtn || !stateEl) return;

  function fmtDate(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleString();
    } catch {
      return iso || "";
    }
  }

  function setState(txt) {
    stateEl.textContent = txt;
  }

  function isAdmin(user) {
    const roles = user?.app_metadata?.roles || [];
    return roles.includes("admin");
  }

  async function loadSubmissions() {
    const user = window.netlifyIdentity && window.netlifyIdentity.currentUser();
    if (!user) {
      setState("Please login.");
      tableWrap.style.display = "none";
      return;
    }
    if (!isAdmin(user)) {
      setState("Access denied. Your account has no admin role.");
      tableWrap.style.display = "none";
      return;
    }

    setState("Loading submissions…");

    const token = user.token && user.token.access_token;
    const res = await fetch("/.netlify/functions/getSubmissions?form=contact", {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      const txt = await res.text();
      setState("Error: " + txt);
      tableWrap.style.display = "none";
      return;
    }

    const data = await res.json();
    const items = data.items || [];

    if (!items.length) {
      setState("No submissions yet.");
      tableWrap.style.display = "none";
      return;
    }

    tbody.innerHTML = items
      .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
      .map((it) => {
        const d = it.data || {};
        const name = (d.name || "").toString();
        const email = (d.email || "").toString();
        const discord = (d.discord || "").toString();
        const msg = (d.message || d.inquiry || "").toString();

        return `
          <tr>
            <td style="padding:12px; border-bottom:1px solid rgba(0,0,0,.06); white-space:nowrap;">${fmtDate(it.created_at)}</td>
            <td style="padding:12px; border-bottom:1px solid rgba(0,0,0,.06);">${escapeHtml(name)}</td>
            <td style="padding:12px; border-bottom:1px solid rgba(0,0,0,.06);">${escapeHtml(email)}</td>
            <td style="padding:12px; border-bottom:1px solid rgba(0,0,0,.06);">${escapeHtml(discord)}</td>
            <td style="padding:12px; border-bottom:1px solid rgba(0,0,0,.06); min-width:260px;">${escapeHtml(msg)}</td>
          </tr>
        `;
      })
      .join("");

    setState(`Loaded ${items.length} submissions.`);
    tableWrap.style.display = "block";
  }

  function escapeHtml(str) {
    return (str || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  // Identity init
  if (window.netlifyIdentity) {
    window.netlifyIdentity.on("init", () => {
      const user = window.netlifyIdentity.currentUser();
      loginBtn.style.display = user ? "none" : "inline-flex";
      logoutBtn.style.display = user ? "inline-flex" : "none";
      refreshBtn.style.display = user ? "inline-flex" : "none";
      loadSubmissions();
    });

    window.netlifyIdentity.on("login", () => {
      window.netlifyIdentity.close();
      loginBtn.style.display = "none";
      logoutBtn.style.display = "inline-flex";
      refreshBtn.style.display = "inline-flex";
      loadSubmissions();
    });

    window.netlifyIdentity.on("logout", () => {
      loginBtn.style.display = "inline-flex";
      logoutBtn.style.display = "none";
      refreshBtn.style.display = "none";
      setState("Logged out.");
      tableWrap.style.display = "none";
    });

    window.netlifyIdentity.init();
  } else {
    setState("Netlify Identity widget not loaded.");
  }

  loginBtn.addEventListener("click", () => window.netlifyIdentity && window.netlifyIdentity.open());
  logoutBtn.addEventListener("click", () => window.netlifyIdentity && window.netlifyIdentity.logout());
  refreshBtn.addEventListener("click", loadSubmissions);
})();

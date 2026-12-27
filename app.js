
(() => {
"use strict";

/* =========================================
   TERMINMANAGER
   by jwan
   ========================================= */

const $ = selector => document.querySelector(selector);

const $$ = selector =>
    [...document.querySelectorAll(selector)];

const fmt = (value, options = {}) =>
    new Intl.DateTimeFormat("de-DE", options)
        .format(new Date(value));

const cfg = window.TM_CONFIG || {};

const configured = Boolean(
    cfg.SUPABASE_URL?.startsWith("https://") &&
    cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_URL.includes("DEIN-") &&
    !cfg.SUPABASE_ANON_KEY.includes("DEIN_")
);

/* =========================================
   KONFIGURATION
   ========================================= */

const PIN_LENGTH = 6;

const SESSION_KEY = "tm-session";
const ACCOUNT_KEY = "tm-account-key";
const REMEMBER_KEY = "tm-remember";
const THEME_KEY = "tm-theme";

let page = "home";
let editing = null;
let items = [];

let session =
    sessionStorage.getItem(SESSION_KEY) ||
    localStorage.getItem(SESSION_KEY) ||
    "";

let accountKey =
    localStorage.getItem(ACCOUNT_KEY) || "";

let remember =
    localStorage.getItem(REMEMBER_KEY) === "1";

let theme =
    localStorage.getItem(THEME_KEY) || "dark";

let pushSub = null;
let saving = false;
let toastTimer = null;

if (theme === "light") {
    document.body.classList.add("light");
}

/* =========================================
   HILFSFUNKTIONEN
   ========================================= */

function toast(message) {
    const element = $("#toast");

    if (!element) return;

    element.textContent = message;
    element.style.display = "block";

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        element.style.display = "none";
    }, 4000);
}

function esc(value = "") {
    return String(value ?? "").replace(
        /[&<>"']/g,
        char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[char])
    );
}

function validPin(pin) {
    return new RegExp(
        `^\\d{${PIN_LENGTH}}$`
    ).test(pin);
}

function saveSession(token, shouldRemember) {
    session = token;
    remember = Boolean(shouldRemember);

    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);

    if (remember) {
        localStorage.setItem(SESSION_KEY, token);
        localStorage.setItem(REMEMBER_KEY, "1");
    } else {
        sessionStorage.setItem(SESSION_KEY, token);
        localStorage.removeItem(REMEMBER_KEY);
    }
}

function clearSession() {
    session = "";

    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
}

function isValidDate(value) {
    return Number.isFinite(new Date(value).getTime());
}

/* =========================================
   SUPABASE EDGE FUNCTION API
   ========================================= */

async function api(action, data = {}) {
    if (!configured) {
        throw new Error(
            "Bitte überprüfe deine Supabase-Daten in config.js."
        );
    }

    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, 20000);

    try {
        const response = await fetch(
            cfg.SUPABASE_URL +
            "/functions/v1/terminmanager",
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json",
                    "apikey": cfg.SUPABASE_ANON_KEY,
                    "Authorization":
                        "Bearer " +
                        (session || cfg.SUPABASE_ANON_KEY)
                },

                body: JSON.stringify({
                    action,
                    ...data
                }),

                signal: controller.signal
            }
        );

        const result = await response.json()
            .catch(() => ({
                error: "Serverantwort konnte nicht gelesen werden."
            }));

        if (!response.ok) {
            throw new Error(
                result.error ||
                `Serverfehler ${response.status}`
            );
        }

        return result;

    } catch (error) {
        if (error.name === "AbortError") {
            throw new Error(
                "Die Verbindung hat zu lange gedauert."
            );
        }

        throw error;

    } finally {
        clearTimeout(timeout);
    }
}

/* =========================================
   TERMINE LADEN
   ========================================= */

async function refresh() {
    const result = await api("appointments-list");

    items = Array.isArray(result.appointments)
        ? result.appointments
        : [];

    render();
}

function future() {
    return items
        .filter(item =>
            !item.done &&
            new Date(item.starts_at) >= new Date()
        )
        .sort((a, b) =>
            new Date(a.starts_at) -
            new Date(b.starts_at)
        );
}

function past() {
    return items
        .filter(item =>
            item.done ||
            new Date(item.starts_at) < new Date()
        )
        .sort((a, b) =>
            new Date(b.starts_at) -
            new Date(a.starts_at)
        );
}

/* =========================================
   TERMIN-KARTEN
   ========================================= */

function row(item) {
    const date = new Date(item.starts_at);

    return `
    <article class="row ${item.done ? "done" : ""}">

        <div class="date">
            <b>${fmt(date, { day: "2-digit" })}</b>
            <span>${fmt(date, { month: "short" })}</span>
        </div>

        <div class="rowmain">

            <h3>
                ${esc(item.title)}
                ${item.done
                    ? '<span class="tag">ERLEDIGT</span>'
                    : ""}
            </h3>

            <div class="rowmeta">
                <span>
                    ◷ ${fmt(date, {
                        weekday: "short",
                        hour: "2-digit",
                        minute: "2-digit"
                    })} Uhr
                </span>

                ${item.location
                    ? `<span>⌖ ${esc(item.location)}</span>`
                    : ""}

                <span>
                    ${esc(item.category || "Privat")}
                </span>
            </div>
        </div>

        <div class="actions">

            <button
                data-action="done"
                data-id="${esc(item.id)}"
                title="Erledigt / offen"
            >✓</button>

            <button
                data-action="edit"
                data-id="${esc(item.id)}"
                title="Bearbeiten"
            >✎</button>

            <button
                data-action="duplicate"
                data-id="${esc(item.id)}"
                title="Duplizieren"
            >▢</button>

            <button
                data-action="delete"
                data-id="${esc(item.id)}"
                title="Löschen"
            >×</button>

        </div>

    </article>
    `;
}

/* =========================================
   COUNTDOWN
   ========================================= */

function countdown(value) {
    const seconds = Math.max(
        0,
        Math.floor(
            (new Date(value) - Date.now()) / 1000
        )
    );

    const days = Math.floor(seconds / 86400);

    const hours = Math.floor(
        (seconds % 86400) / 3600
    );

    const minutes = Math.floor(
        (seconds % 3600) / 60
    );

    return `
    <div class="count">

        <b>${days}</b>
        <span>Tage</span>

        <b>${String(hours).padStart(2, "0")}</b>
        <span>Std.</span>

        <b>${String(minutes).padStart(2, "0")}</b>
        <span>Min.</span>

    </div>
    `;
}

/* =========================================
   SEITEN DARSTELLEN
   ========================================= */

function render() {
    $$("[data-page]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.page === page
        );
    });

    const upcoming = future();
    const previous = past();

    if (page === "home") {
        const week = upcoming
            .filter(item =>
                new Date(item.starts_at).getTime() <=
                Date.now() + 7 * 86400000
            )
            .slice(0, 3);

        const next = week[0];

        $("#app").innerHTML = next
            ? `
            <section class="hero">

                <div class="eyebrow">
                    ALS NÄCHSTES
                </div>

                <h2>Dein nächster Termin</h2>

                <h3>${esc(next.title)}</h3>

                <div class="meta">

                    <span>
                        ▦ ${fmt(next.starts_at, {
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                            year: "numeric"
                        })}
                    </span>

                    <span>
                        ◷ ${fmt(next.starts_at, {
                            hour: "2-digit",
                            minute: "2-digit"
                        })} Uhr
                    </span>

                    ${next.location
                        ? `<span>⌖ ${esc(next.location)}</span>`
                        : ""}

                    ${next.address
                        ? `<span>⌖ ${esc(next.address)}</span>`
                        : ""}

                </div>

                ${countdown(next.starts_at)}

                ${next.description
                    ? `<p class="meta">${esc(next.description)}</p>`
                    : ""}

            </section>

            ${week.length > 1
                ? `
                <div class="section">
                    <h2>Weitere Termine</h2>
                </div>

                <div class="list">
                    ${week.slice(1).map(row).join("")}
                </div>
                `
                : ""}
            `
            : `
            <section class="hero">
                <div class="empty">
                    Keine Termine in den nächsten sieben Tagen.
                </div>
            </section>
            `;
    }

    else if (page === "appointments") {
        $("#app").innerHTML = `
        <div class="pagehead">

            <div>
                <div class="eyebrow">
                    DEINE PLANUNG
                </div>

                <h1>Alle deine Termine</h1>

                <p class="sub">
                    Deine Termine chronologisch sortiert.
                </p>
            </div>

            <button class="btn" id="newAppointment">
                ＋ Neuer Termin
            </button>

        </div>

        <input
            class="search"
            id="search"
            placeholder="Termine durchsuchen …"
        >

        <div id="results"></div>
        `;

        $("#newAppointment").onclick = () => openModal();

        drawResults();
    }

    else if (page === "settings") {
        renderSettings();
    }
}

/* =========================================
   TERMINSUCHE
   ========================================= */

function drawResults() {
    const search = $("#search");

    if (!search) return;

    const query = search.value.toLowerCase();

    const matches = item =>
        [
            item.title,
            item.location,
            item.address,
            item.category,
            item.description
        ]
            .join(" ")
            .toLowerCase()
            .includes(query);

    const upcoming = future().filter(matches);
    const previous = past().filter(matches);

    $("#results").innerHTML = `
        <h2 class="sectionlabel">
            Bevorstehend · ${upcoming.length}
        </h2>

        <div class="list">
            ${upcoming.map(row).join("") ||
            '<div class="emptybox">Keine Termine gefunden.</div>'}
        </div>

        <h2 class="sectionlabel" style="margin-top:35px">
            Vergangene Termine · ${previous.length}
        </h2>

        <div class="list">
            ${previous.map(row).join("") ||
            '<div class="emptybox">Keine vergangenen Termine.</div>'}
        </div>
    `;

    search.oninput = drawResults;
}

/* =========================================
   NAVIGATION
   ========================================= */

function go(destination) {
    page = destination;
    render();
}

$$("[data-page]").forEach(button => {
    button.onclick = () => go(button.dataset.page);
});

$("#topAdd").onclick = () => openModal();
$("#mobileAdd").onclick = () => openModal();

/* =========================================
   DARK MODE / LIGHT MODE
   ========================================= */

function toggleTheme() {
    document.body.classList.toggle("light");

    theme = document.body.classList.contains("light")
        ? "light"
        : "dark";

    localStorage.setItem(THEME_KEY, theme);
}

$("#theme").onclick = toggleTheme;

/* =========================================
   TERMINFORMULAR
   ========================================= */

function openModal(item = null) {
    editing = item;

    $("#modalTitle").textContent = item
        ? "Termin bearbeiten"
        : "Neuer Termin";

    $("#title").value = item?.title || "";
    $("#location").value = item?.location || "";
    $("#address").value = item?.address || "";
    $("#description").value = item?.description || "";
    $("#category").value = item?.category || "Privat";

    const date = item
        ? new Date(item.starts_at)
        : new Date(Date.now() + 3600000);

    $("#date").value = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
    ].join("-");

    $("#time").value = date.toTimeString().slice(0, 5);

    const selected = Array.isArray(item?.reminders)
        ? item.reminders.map(Number)
        : item
            ? []
            : [10080, 1440, 0];

    $$(".checks input").forEach(checkbox => {
        checkbox.checked = selected.includes(
            Number(checkbox.value)
        );
    });

    $("#modalbg").classList.add("show");
}

function closeModal() {
    $("#modalbg").classList.remove("show");
}

$("#close").onclick = closeModal;
$("#cancel").onclick = closeModal;

$("#modalbg").onclick = event => {
    if (event.target.id === "modalbg") {
        closeModal();
    }
};

/* =========================================
   TERMIN SPEICHERN
   ========================================= */

$("#form").onsubmit = async event => {
    event.preventDefault();

    if (saving) return;

    const date = new Date(
        $("#date").value + "T" + $("#time").value
    );

    if (!isValidDate(date)) {
        toast("Bitte Datum und Uhrzeit überprüfen.");
        return;
    }

    if (date < new Date()) {
        toast("Bitte wähle einen zukünftigen Zeitpunkt.");
        return;
    }

    const title = $("#title").value.trim();

    if (!title) {
        toast("Bitte gib einen Titel ein.");
        return;
    }

    const reminders = $$(".checks input:checked")
        .map(checkbox => Number(checkbox.value));

    const appointment = {
        ...(editing?.id ? { id: editing.id } : {}),

        title,
        location: $("#location").value.trim(),
        address: $("#address").value.trim(),
        description: $("#description").value.trim(),
        category: $("#category").value,

        starts_at: date.toISOString(),

        done: editing?.done || false,

        reminders
    };

    const saveButton = $("#form button[type='submit']");

    saving = true;
    saveButton.disabled = true;
    saveButton.textContent = "Speichert …";

    try {
        await api("appointment-save", {
            appointment
        });

        await refresh();

        closeModal();

        toast(
            "Termin gespeichert. Erinnerungen wurden übermittelt."
        );

    } catch (error) {
        console.error(error);
        toast(error.message);

    } finally {
        saving = false;
        saveButton.disabled = false;
        saveButton.textContent = "Termin speichern";
    }
};

/* =========================================
   TERMINAKTIONEN
   ========================================= */

async function toggleDone(id) {
    const item = items.find(
        appointment => String(appointment.id) === String(id)
    );

    if (!item) return;

    try {
        await api("appointment-save", {
            appointment: {
                ...item,
                done: !item.done
            }
        });

        await refresh();

    } catch (error) {
        toast(error.message);
    }
}

function editItem(id) {
    const item = items.find(
        appointment => String(appointment.id) === String(id)
    );

    if (item) openModal(item);
}

function duplicateItem(id) {
    const item = items.find(
        appointment => String(appointment.id) === String(id)
    );

    if (!item) return;

    openModal({
        ...item,
        id: null,
        title: item.title + " (Kopie)",
        done: false
    });
}

async function deleteItem(id) {
    if (!confirm("Diesen Termin wirklich löschen?")) {
        return;
    }

    try {
        await api("appointment-delete", { id });

        await refresh();

        toast("Termin gelöscht.");

    } catch (error) {
        toast(error.message);
    }
}

document.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");

    if (!button) return;

    const { action, id } = button.dataset;

    if (action === "done") toggleDone(id);
    if (action === "edit") editItem(id);
    if (action === "duplicate") duplicateItem(id);
    if (action === "delete") deleteItem(id);
});

/* =========================================
   DATEN EXPORTIEREN
   ========================================= */

function exportData() {
    const blob = new Blob(
        [JSON.stringify(items, null, 2)],
        { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = "terminmanager-export.json";

    link.click();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 1000);
}

/* =========================================
   ALLE TERMINE LÖSCHEN
   ========================================= */

async function clearAll() {
    if (!confirm("Wirklich alle Termine löschen?")) {
        return;
    }

    if (!confirm(
        "Diese Aktion kann nicht rückgängig gemacht werden."
    )) {
        return;
    }

    try {
        await api("appointments-clear");

        await refresh();

        toast("Alle Termine wurden gelöscht.");

    } catch (error) {
        toast(error.message);
    }
}

/* =========================================
   PUSH STATUS
   ========================================= */

function pushStatus() {
    if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
    ) {
        return "Nicht unterstützt";
    }

    if (Notification.permission === "granted") {
        return "Berechtigung erteilt";
    }

    if (Notification.permission === "denied") {
        return "Blockiert";
    }

    return "Noch nicht aktiviert";
}

/* =========================================
   VAPID SCHLÜSSEL
   ========================================= */

function b64(value) {
    const padding = "=".repeat(
        (4 - value.length % 4) % 4
    );

    const base64 = (
        value + padding
    )
        .replace(/-/g, "+")
        .replace(/_/g, "/");

    return Uint8Array.from(
        atob(base64),
        char => char.charCodeAt(0)
    );
}

/* =========================================
   PUSH AKTIVIEREN
   ========================================= */

async function enablePush() {
    try {
        if (
            !cfg.VAPID_PUBLIC_KEY ||
            cfg.VAPID_PUBLIC_KEY.includes("DEIN_")
        ) {
            throw new Error(
                "Der VAPID Public Key fehlt in config.js."
            );
        }

        if (
            !("serviceWorker" in navigator) ||
            !("PushManager" in window) ||
            !("Notification" in window)
        ) {
            throw new Error(
                "Push wird auf diesem Gerät nicht unterstützt."
            );
        }

        const permission =
            await Notification.requestPermission();

        if (permission !== "granted") {
            throw new Error(
                "Benachrichtigungen wurden nicht erlaubt."
            );
        }

        const registration =
            await navigator.serviceWorker.register("./sw.js");

        await navigator.serviceWorker.ready;

        let subscription =
            await registration.pushManager.getSubscription();

        if (!subscription) {
            subscription =
                await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey:
                        b64(cfg.VAPID_PUBLIC_KEY)
                });
        }

        await api("push-subscribe", {
            subscription: subscription.toJSON(),
            device: navigator.userAgent.slice(0, 160)
        });

        pushSub = subscription;

        toast("Push-Benachrichtigungen aktiviert.");

        render();

    } catch (error) {
        console.error(error);
        toast(error.message);
    }
}

/* =========================================
   TESTBENACHRICHTIGUNG
   ========================================= */

async function testPush() {
    try {
        await api("push-test");

        toast("Push-Test wurde angefordert.");

    } catch (error) {
        toast(error.message);
    }
}

/* =========================================
   PUSH DEAKTIVIEREN
   ========================================= */

async function disablePush() {
    try {
        const registration =
            await navigator.serviceWorker.getRegistration("./");

        const subscription =
            await registration?.pushManager.getSubscription();

        if (subscription) {
            await api("push-unsubscribe", {
                endpoint: subscription.endpoint
            });

            await subscription.unsubscribe();
        }

        pushSub = null;

        toast("Dieses Gerät wurde entkoppelt.");

        render();

    } catch (error) {
        toast(error.message);
    }
}

/* =========================================
   GERÄTE ANZEIGEN
   ========================================= */

async function listDevices() {
    try {
        const result = await api("push-devices");

        const devices = result.devices || [];

        if (!devices.length) {
            alert("Keine Geräte verbunden.");
            return;
        }

        alert(
            devices.map((device, index) =>
                `${index + 1}. ${device.device || "Gerät"}\n` +
                `Hinzugefügt: ${
                    device.created_at
                        ? new Date(device.created_at)
                            .toLocaleString("de-DE")
                        : "Unbekannt"
                }`
            ).join("\n\n")
        );

    } catch (error) {
        toast(error.message);
    }
}

/* =========================================
   PIN ÄNDERN
   ========================================= */

async function changePin() {
    const oldPin = prompt(
        "Aktuelle sechsstellige PIN eingeben:"
    );

    if (oldPin === null) return;

    const newPin = prompt(
        "Neue sechsstellige PIN eingeben:"
    );

    if (newPin === null) return;

    const confirmPin = prompt(
        "Neue PIN wiederholen:"
    );

    if (confirmPin === null) return;

    if (
        !validPin(oldPin) ||
        !validPin(newPin)
    ) {
        toast("Die PIN muss genau sechs Ziffern haben.");
        return;
    }

    if (newPin !== confirmPin) {
        toast("Die neuen PINs stimmen nicht überein.");
        return;
    }

    try {
        await api("pin-change", {
            old_pin: oldPin,
            new_pin: newPin
        });

        toast("PIN wurde geändert.");

    } catch (error) {
        toast(error.message);
    }
}

/* =========================================
   KONTOSCHLÜSSEL
   ========================================= */

function showAccountKey() {
    if (!accountKey) {
        toast(
            "Kein Kontoschlüssel auf diesem Gerät gespeichert."
        );
        return;
    }

    alert(
        "Dein Kontoschlüssel:\n\n" +
        accountKey +
        "\n\nBewahre ihn sicher auf."
    );
}

/* =========================================
   ABMELDEN
   ========================================= */

async function logout() {
    try {
        await api("logout");
    } catch (error) {
        console.warn(error);
    }

    clearSession();

    items = [];

    showLogin("login");
}

/* =========================================
   ANMELDUNG
   ========================================= */

function showLogin(mode = "login", key = "") {
    const box = $("#loginbox");

    $("#loginbg").classList.add("show");

    const isCreate = mode === "create";

    if (isCreate) {
        box.innerHTML = `
        <div class="eyebrow">
            DEIN PERSÖNLICHER BEREICH
        </div>

        <h1>Willkommen beim Terminmanager</h1>

        <p>
            Erstelle deinen persönlichen
            sechsstelligen Zugangscode.
        </p>

        <form id="authform">

            <label>
                Neue sechsstellige PIN

                <input
                    id="pin"
                    type="password"
                    inputmode="numeric"
                    autocomplete="new-password"
                    maxlength="6"
                    pattern="[0-9]{6}"
                    required
                    placeholder="••••••"
                >
            </label>

            <label>
                PIN wiederholen

                <input
                    id="pin2"
                    type="password"
                    inputmode="numeric"
                    autocomplete="new-password"
                    maxlength="6"
                    pattern="[0-9]{6}"
                    required
                    placeholder="••••••"
                >
            </label>

            <div class="notice">
                Deine PIN schützt zusammen mit deinem
                Kontoschlüssel den Zugang zu deinem Konto.

                Bewahre deinen Kontoschlüssel sicher auf.
                Die PIN kann ohne Wiederherstellungsverfahren
                nicht zurückgesetzt werden.
            </div>

            <div id="authError" role="alert" aria-live="polite"
                hidden style="margin:14px 0;padding:12px;border-radius:10px;background:#7f1d1d;color:#fff;font-size:13px;line-height:1.5;white-space:pre-wrap"></div>

            <button class="btn" type="submit">
                Konto erstellen
            </button>

        </form>

        <div class="loginlinks">
            <button id="switchlogin">
                Ich habe bereits ein Konto
            </button>
        </div>
        `;
    }

    else {
        box.innerHTML = `
        <div class="eyebrow">
            SICHERER ZUGANG
        </div>

        <h1>Schön, dass du da bist.</h1>

        <p>
            Melde dich mit deinem Kontoschlüssel
            und deiner sechsstelligen PIN an.
        </p>

        <form id="authform">

            <label>
                Kontoschlüssel

                <input
                    id="accountkey"
                    autocomplete="off"
                    required
                    placeholder="Dein Kontoschlüssel"
                    value="${esc(key || accountKey)}"
                    style="letter-spacing:0"
                >
            </label>

            <label>
                Sechsstellige PIN

                <input
                    id="pin"
                    type="password"
                    inputmode="numeric"
                    autocomplete="current-password"
                    maxlength="6"
                    pattern="[0-9]{6}"
                    required
                    placeholder="••••••"
                >
            </label>

            <label style="display:flex;align-items:center;gap:8px">
                <input
                    type="checkbox"
                    id="remember"
                    ${remember ? "checked" : ""}
                    style="width:auto"
                >

                Auf diesem Gerät angemeldet bleiben
            </label>

            <div id="authError" role="alert" aria-live="polite"
                hidden style="margin:14px 0;padding:12px;border-radius:10px;background:#7f1d1d;color:#fff;font-size:13px;line-height:1.5;white-space:pre-wrap"></div>

            <button class="btn" type="submit">
                Anmelden
            </button>

        </form>

        <div class="loginlinks">

            <button id="switchcreate">
                Neues Konto erstellen
            </button>

            <button id="helpkey">
                Warum brauche ich den Schlüssel?
            </button>

        </div>
        `;
    }

    /* =====================================
       ANMELDEFORMULAR
       ===================================== */

    $("#authform").onsubmit = async event => {
        event.preventDefault();

        const pin = $("#pin").value;
        const errorBox = $("#authError");

        if (errorBox) {
            errorBox.hidden = true;
            errorBox.textContent = "";
        }

        if (!validPin(pin)) {
            if (errorBox) {
                errorBox.textContent =
                    "Bitte gib genau sechs Ziffern ein.";
                errorBox.hidden = false;
            } else {
                toast("Bitte gib genau sechs Ziffern ein.");
            }
            return;
        }

        const submitButton =
            $("#authform button[type='submit']") ||
            $("#authform button.btn");

        submitButton.disabled = true;

        try {
            let result;
            let nextAccountKey;
            let shouldRemember;

            if (isCreate) {
                if (pin !== $("#pin2").value) {
                    throw new Error(
                        "Die PINs stimmen nicht überein."
                    );
                }

                result = await api("account-create", {
                    pin
                });

                if (!result.account_key) {
                    throw new Error(
                        "Der Server hat keinen Kontoschlüssel zurückgegeben."
                    );
                }

                nextAccountKey = result.account_key;

                alert(
                    "Dein persönlicher Kontoschlüssel:\n\n" +
                    nextAccountKey +
                    "\n\nBitte sicher aufbewahren!"
                );

                shouldRemember = confirm(
                    "Auf diesem Gerät angemeldet bleiben?"
                );
            }

            else {
                nextAccountKey =
                    $("#accountkey").value.trim();

                result = await api("account-login", {
                    pin,
                    account_key: nextAccountKey
                });

                shouldRemember =
                    $("#remember").checked;
            }

            if (!result.session_token) {
                throw new Error(
                    "Der Server hat keine gültige Sitzung zurückgegeben."
                );
            }

            accountKey = nextAccountKey;

            saveSession(
                result.session_token,
                shouldRemember
            );

            if (shouldRemember) {
                localStorage.setItem(
                    ACCOUNT_KEY,
                    accountKey
                );
            } else {
                localStorage.removeItem(ACCOUNT_KEY);
            }

            $("#loginbg").classList.remove("show");

            await refresh();

        } catch (error) {
            console.error(
                "Anmeldung/Kontoerstellung fehlgeschlagen:",
                error
            );

            const currentErrorBox = $("#authError");

            const message = error?.message ||
                "Unbekannter Fehler. Bitte versuche es erneut.";

            if (currentErrorBox) {
                currentErrorBox.textContent = message;
                currentErrorBox.hidden = false;
            } else {
                toast(message);
            }

        } finally {
            submitButton.disabled = false;
        }
    };

    if ($("#switchlogin")) {
        $("#switchlogin").onclick =
            () => showLogin("login");
    }

    if ($("#switchcreate")) {
        $("#switchcreate").onclick =
            () => showLogin("create");
    }

    if ($("#helpkey")) {
        $("#helpkey").onclick = () => {
            alert(
                "Dein Kontoschlüssel identifiziert dein Konto.\n\n" +
                "Auf einem neuen Gerät benötigst du " +
                "den Kontoschlüssel und deine PIN."
            );
        };
    }
}

/* =========================================
   EINSTELLUNGEN
   ========================================= */

function renderSettings() {
    $("#app").innerHTML = `
    <div class="pagehead">
        <div>
            <div class="eyebrow">
                PERSÖNLICH ANPASSEN
            </div>

            <h1>Einstellungen</h1>

            <p class="sub">
                Passe deinen Terminmanager an.
            </p>
        </div>
    </div>

    <div class="settings">

        <section class="card">
            <h3>Darstellung</h3>

            <p>
                Wechsle zwischen Dark Mode und Light Mode.
            </p>

            <button class="btn secondary" id="settingsTheme">
                Darstellung wechseln
            </button>
        </section>

        <section class="card">
            <h3>Push-Benachrichtigungen</h3>

            <p>
                Status: <b>${esc(pushStatus())}</b>
            </p>

            <p>
                Aktiviere Erinnerungen für dieses Gerät.
                Der automatische Versand benötigt
                einen eingerichteten Push-Dienst.
            </p>

            <button class="btn secondary" id="enablePush">
                Push aktivieren
            </button>

            <button class="btn secondary" id="testPush">
                Test senden
            </button>

            <button class="btn secondary" id="disablePush">
                Gerät entkoppeln
            </button>
        </section>

        <section class="card">
            <h3>Apple Watch</h3>

            <p>
                Unterstützte iPhone-Mitteilungen können
                auf deiner Apple Watch angezeigt werden.

                Dafür müssen zuerst die Push-Mitteilungen
                auf deinem iPhone funktionieren.
            </p>
        </section>

        <section class="card">
            <h3>Deine Daten</h3>

            <p>
                Exportiere deine Termine oder lösche
                alle gespeicherten Termine.
            </p>

            <button class="btn secondary" id="exportData">
                Termine exportieren
            </button>

            <button class="btn secondary" id="clearAll">
                Alle Termine löschen
            </button>
        </section>

        <section class="card">
            <h3>Konto & Sicherheit</h3>

            <p>
                Verwalte deine PIN und deinen Kontoschlüssel.
            </p>

            <button class="btn secondary" id="showAccountKey">
                Kontoschlüssel anzeigen
            </button>

            <button class="btn secondary" id="changePin">
                PIN ändern
            </button>

            <button class="btn secondary" id="logout">
                Abmelden
            </button>
        </section>

        <section class="card">
            <h3>Geräte</h3>

            <p>
                Zeige registrierte Push-Geräte an.
            </p>

            <button class="btn secondary" id="listDevices">
                Aktive Geräte anzeigen
            </button>
        </section>

    </div>
    `;

    $("#settingsTheme").onclick = toggleTheme;
    $("#enablePush").onclick = enablePush;
    $("#testPush").onclick = testPush;
    $("#disablePush").onclick = disablePush;
    $("#exportData").onclick = exportData;
    $("#clearAll").onclick = clearAll;
    $("#showAccountKey").onclick = showAccountKey;
    $("#changePin").onclick = changePin;
    $("#logout").onclick = logout;
    $("#listDevices").onclick = listDevices;
}

/* =========================================
   APP STARTEN
   ========================================= */

async function start() {
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker
            .register("./sw.js")
            .catch(error => {
                console.warn(
                    "Service Worker konnte nicht gestartet werden:",
                    error
                );
            });
    }

    if (!configured) {
        $("#loginbg").classList.remove("show");

        $("#app").innerHTML = `
        <section class="hero">

            <div class="eyebrow">
                EINRICHTUNG ERFORDERLICH
            </div>

            <h2>Supabase verbinden</h2>

            <p class="empty">
                Bitte überprüfe deine config.js.
            </p>

        </section>
        `;

        return;
    }

    if (!session) {
        showLogin(accountKey ? "login" : "create");
        return;
    }

    try {
        await refresh();

        $("#loginbg").classList.remove("show");

    } catch (error) {
        console.error(error);

        clearSession();

        showLogin("login");

        toast("Bitte melde dich erneut an.");
    }
}

/* =========================================
   COUNTDOWN AKTUALISIEREN
   ========================================= */

setInterval(() => {
    if (
        page === "home" &&
        !$("#loginbg").classList.contains("show")
    ) {
        render();
    }
}, 30000);

/* =========================================
   START
   ========================================= */

start();

})();

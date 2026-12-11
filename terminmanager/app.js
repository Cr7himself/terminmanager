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
     

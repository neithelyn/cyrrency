const MAIN_API = "https://open.er-api.com/v6/latest/";
const BACKUP_APIS = [
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/",
  "https://latest.currency-api.pages.dev/v1/currencies/"
];
const POPULAR = ["USD", "EUR", "RUB", "KGS", "KZT", "CNY", "TRY", "GBP", "JPY", "AED"];
const HISTORY_KEY = "currencyx-history";

const $ = id => document.getElementById(id);
const cache = {};

const currencyNames = new Intl.DisplayNames(["ru"], { type: "currency" });
const NAME_FIX = { KGS: "Кыргызский сом" };
const nameOf = code => {
  if (NAME_FIX[code]) return NAME_FIX[code];
  try { const n = currencyNames.of(code); return n.charAt(0).toUpperCase() + n.slice(1); }
  catch { return code; }
};

const WORLD_CURRENCIES = new Set(
  typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("currency") : []
);
const isWorldCurrency = code =>
  /^[A-Z]{3}$/.test(code) && (WORLD_CURRENCIES.size === 0 || WORLD_CURRENCIES.has(code));

const format = n => n.toLocaleString("ru-RU", { maximumFractionDigits: n < 1 ? 4 : 2 });

async function fromMainApi(base) {
  const res = await fetch(MAIN_API + base);
  if (!res.ok) throw new Error("Ошибка сети: " + res.status);
  const data = await res.json();
  if (data.result !== "success") throw new Error("Ошибка API: " + data["error-type"]);
  return { rates: data.rates, updated: new Date(data.time_last_update_unix * 1000) };
}

async function fromBackupApi(url, base) {
  const res = await fetch(url + base.toLowerCase() + ".json");
  if (!res.ok) throw new Error("Ошибка сети: " + res.status);
  const data = await res.json();
  const rates = {};
  for (const [code, value] of Object.entries(data[base.toLowerCase()])) {
    const upper = code.toUpperCase();
    if (isWorldCurrency(upper)) rates[upper] = value;
  }
  rates[base] = 1;
  return { rates, updated: new Date(data.date) };
}

async function getRates(base) {
  if (cache[base]) return cache[base];
  const sources = [() => fromMainApi(base), ...BACKUP_APIS.map(url => () => fromBackupApi(url, base))];
  for (const load of sources) {
    try {
      cache[base] = await load();
      return cache[base];
    } catch (err) {
      console.warn("API не ответил, пробуем следующий:", err.message);
    }
  }
  throw new Error("Нет связи с сервером курсов. Проверьте интернет и откройте файл в браузере (Chrome, Edge).");
}

async function convert(saveToHistory = false) {
  const amount = parseFloat($("amount").value);
  const from = $("from").value;
  const to = $("to").value;

  $("fromName").textContent = nameOf(from);
  $("toName").textContent = nameOf(to);

  if (isNaN(amount) || amount < 0) {
    $("result").textContent = "—";
    $("rateLine").innerHTML = `<span class="error">Введите правильную сумму</span>`;
    return;
  }

  try {
    const data = await getRates(from);
    const rate = data.rates[to];
    if (rate === undefined) throw new Error(`Нет курса для ${to}`);
    const converted = amount * rate;

    $("result").textContent = format(converted);
    $("rateLine").innerHTML = `1 ${from} = <b>${format(rate)} ${to}</b>`;
    $("updated").textContent = "Курсы обновлены: " + data.updated.toLocaleString("ru-RU");

    renderPopular(from, data.rates);
    if (saveToHistory) addHistory(`${format(amount)} ${from} → ${format(converted)} ${to}`);
  } catch (err) {
    $("rateLine").innerHTML = `<span class="error">${err.message}</span>`;
  }
}

function renderPopular(base, rates) {
  $("popularTitle").textContent = `Популярные валюты за 1 ${base}`;
  $("popular").innerHTML = POPULAR
    .filter(code => code !== base && rates[code])
    .slice(0, 9)
    .map(code => `
      <div class="rate-card" data-code="${code}">
        <div class="code">${code}</div>
        <div class="value">${format(rates[code])}</div>
        <div class="name">${nameOf(code)}</div>
      </div>`).join("");
}

$("popular").addEventListener("click", e => {
  const card = e.target.closest(".rate-card");
  if (!card) return;
  $("to").value = card.dataset.code;
  convert(true);
});

function getHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch { return []; }
}

function addHistory(text) {
  const time = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const list = [{ text, time }, ...getHistory()].slice(0, 5);
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); } catch {}
  renderHistory();
}

function renderHistory() {
  const list = getHistory();
  $("history").innerHTML = list.length === 0
    ? `<li class="empty">Пока нет конвертаций</li>`
    : list.map(h => `<li><span>${h.text}</span><time>${h.time}</time></li>`).join("");
}

$("convertBtn").addEventListener("click", () => convert(true));
$("amount").addEventListener("input", () => convert());
$("amount").addEventListener("keydown", e => { if (e.key === "Enter") convert(true); });
$("from").addEventListener("change", () => convert());
$("to").addEventListener("change", () => convert());
$("swapBtn").addEventListener("click", () => {
  [$("from").value, $("to").value] = [$("to").value, $("from").value];
  convert(true);
});

function setLabels(select, long) {
  for (const o of select.options) o.textContent = long ? `${o.value} — ${nameOf(o.value)}` : o.value;
}
for (const id of ["from", "to"]) {
  const sel = $(id);
  sel.addEventListener("mousedown", () => setLabels(sel, true));
  sel.addEventListener("focus", () => setLabels(sel, true));
  sel.addEventListener("change", () => setLabels(sel, false));
  sel.addEventListener("blur", () => setLabels(sel, false));
}

(async () => {
  renderHistory();
  try {
    const data = await getRates("USD");
    const codes = Object.keys(data.rates).sort();
    const options = codes.map(c => `<option value="${c}">${c}</option>`).join("");
    $("from").innerHTML = options;
    $("to").innerHTML = options;
    $("from").value = "USD";
    $("to").value = "KGS";
    $("subtitle").textContent = `Актуальные курсы ${codes.length} валют мира`;
    convert();
  } catch (err) {
    $("rateLine").innerHTML = `<span class="error">${err.message}</span>`;
  }
})();
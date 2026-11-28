const places = {
  dmitrov: {
    status: "Испытательная площадка",
    title: "Полигон НАМИ",
    description: "Контейнерная станция установлена на Дмитровском автополигоне в 2024 году. Подрядчик указывает выдачу 35/70 МПа и номинальную производительность 50 кг/сут. В 2025 году сообщил о заправке опытного автобуса КАМАЗ.",
    link: "https://apa-kandt.ru/projects/vzs-fgup-nami/",
    linkText: "Карточка проекта у подрядчика",
  },
  cherno: {
    status: "Исследовательская площадка",
    title: "Черноголовка",
    description: "Исследовательская станция Центра НТИ работает как площадка для испытаний и партнёрских проектов. В 2023 году РАН сообщила о демонстрации станции с локализованным PEM-электролизёром.",
    link: "https://new.ras.ru/press-center/pervaya-otechestvennaya-vodorodnaya-zapravochnaya-stantsiya-na-osnove-lokalizovannogo-elektrolizera-/",
    linkText: "Сообщение Российской академии наук",
  },
  city: {
    status: "Гипотеза для пилота",
    title: "Депо в Москве",
    description: "Конкретный адрес и оператор пока отсутствуют. Для первого объекта стоит проверить депо с гарантированным спросом, доступом для транспорта поставщика и резервным способом заправки парка.",
    link: "#roadmap",
    linkText: "Этапы выбора площадки",
  },
};

const pins = document.querySelectorAll("[data-location]");
const placeSource = document.querySelector("#place-source");
for (const pin of pins) {
  pin.addEventListener("click", () => {
    const place = places[pin.dataset.location];
    for (const item of pins) item.setAttribute("aria-pressed", String(item === pin));
    document.querySelector("#place-status").textContent = place.status;
    document.querySelector("#place-title").textContent = place.title;
    document.querySelector("#place-text").textContent = place.description;
    placeSource.href = place.link;
    placeSource.textContent = place.linkText;
    placeSource.target = place.link.startsWith("#") ? "_self" : "_blank";
  });
}

const investment = document.querySelector("#investment");
const fields = Array.from(investment.querySelectorAll("input"));
const presets = document.querySelectorAll("[data-load]");
const paybackOutput = document.querySelector("#payback");
const modelStatus = document.querySelector("#model-status");
const metrics = Object.fromEntries(
  ["sales", "surplus", "break-even", "target", "npv"].map((id) => [id, document.getElementById(id)]),
);
const chart = document.querySelector("#scenario-chart");
const decimal = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const signedDecimal = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const pluralRules = new Intl.PluralRules("ru-RU", { maximumFractionDigits: 1 });
const yearUnits = { one: "год", few: "года", many: "лет", other: "года" };
const integer = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const million = 1_000_000;
let previousStatus = "";

function formatNumber(value, formatter = decimal) {
  return formatter.format(value).replace("-", "−");
}

function quantityThreshold(value, capacity) {
  if (!Number.isFinite(value)) return "Недостижима";
  const kilograms = Math.ceil(value - 1e-9);
  return `${formatNumber(kilograms, integer)} кг/сут${kilograms > capacity ? " (выше мощности)" : ""}`;
}

const chartRows = [20, 50, 75, 100].map((load) => {
  const row = document.createElement("div");
  row.className = "bar-row";
  const label = document.createElement("span");
  label.textContent = `${load}%`;
  const track = document.createElement("span");
  track.className = "bar-track";
  const fill = document.createElement("span");
  fill.className = "bar-fill";
  track.append(fill);
  const amount = document.createElement("b");
  row.append(label, track, amount);
  chart.append(row);
  return { load, fill, amount };
});

function updateModel() {
  const state = Object.fromEntries(fields.map((field) => [field.name, field.valueAsNumber]));
  for (const preset of presets) preset.setAttribute("aria-pressed", String(Number(preset.dataset.load) === state.utilization));

  if (fields.some((field) => !field.validity.valid || !Number.isFinite(field.valueAsNumber))) {
    paybackOutput.textContent = "Проверьте ввод";
    paybackOutput.classList.add("long");
    for (const output of Object.values(metrics)) output.textContent = "—";
    chart.hidden = true;
    modelStatus.textContent = "Заполните поля значениями в указанных пределах.";
    previousStatus = "";
    return;
  }

  chart.hidden = false;
  const { capex, capacity, utilization, days, price, fuel, variable, fixed, discount, horizon } = state;
  const volume = capacity * days * utilization / 100;
  const margin = price - fuel - variable;
  const annualFixed = fixed * million;
  const annualCash = volume * margin - annualFixed;
  const operatingBreakEven = margin > 0 ? annualFixed / (margin * days) : Infinity;
  const sevenYears = margin > 0 ? (annualFixed + capex * million / 7) / (margin * days) : Infinity;
  const rate = discount / 100;
  const annuity = rate === 0 ? horizon : -Math.expm1(-horizon * Math.log1p(rate)) / rate;
  const npv = annualCash * annuity - capex * million;

  if (annualCash > 0) {
    const years = capex * million / annualCash;
    const yearsLabel = document.createElement("small");
    yearsLabel.textContent = yearUnits[pluralRules.select(years)];
    paybackOutput.replaceChildren(formatNumber(years), " ", yearsLabel);
    paybackOutput.classList.remove("long");
  } else {
    paybackOutput.textContent = "Без окупаемости";
    paybackOutput.classList.add("long");
  }

  metrics.sales.textContent = `${formatNumber(volume / 1000)} т`;
  metrics.surplus.textContent = `${formatNumber(annualCash / million)} млн ₽/год`;
  metrics["break-even"].textContent = quantityThreshold(operatingBreakEven, capacity);
  metrics.target.textContent = quantityThreshold(sevenYears, capacity);
  metrics.npv.textContent = `${formatNumber(npv / million)} млн ₽`;

  const scenarios = chartRows.map(({ load }) => (capacity * days * load / 100 * margin - annualFixed) / million);
  const maxBar = Math.max(...scenarios.map(Math.abs), 1);
  chartRows.forEach(({ fill, amount }, index) => {
    const result = scenarios[index];
    fill.style.width = `${Math.abs(result) / maxBar * 100}%`;
    fill.classList.toggle("negative", result < 0);
    amount.textContent = formatNumber(result, signedDecimal);
  });
  chart.setAttribute("aria-label", chartRows.map(({ load }, index) => `${load}%: ${formatNumber(scenarios[index], signedDecimal)} млн ₽/год`).join("; "));

  const status = margin <= 0
    ? "Ещё один проданный килограмм не улучшает годовой результат при заданной цене."
    : utilization === 0
      ? "При нулевой загрузке выручки нет."
      : npv < 0
        ? "Отрицательный NPV при выбранной ставке."
        : "NPV при выбранной ставке неотрицателен.";
  if (previousStatus !== status) modelStatus.textContent = status;
  previousStatus = status;
}

for (const preset of presets) {
  preset.addEventListener("click", () => {
    investment.elements.utilization.value = preset.dataset.load;
    updateModel();
  });
}
investment.addEventListener("input", updateModel);
investment.addEventListener("reset", (event) => {
  event.preventDefault();
  for (const field of fields) field.value = field.defaultValue;
  updateModel();
});
investment.addEventListener("submit", (event) => event.preventDefault());
updateModel();

const externalPlayers = {
  sortirovka: "https://www.youtube-nocookie.com/embed/1VM0m9JF6u8",
  aurus: "https://rutube.ru/play/embed/b2decae3e057ceff0c3c89975fc07502/",
  firstStation: "https://www.m24.ru/b/c/1955177.mp4",
  mytishchi: "https://rutube.ru/play/embed/1c3cd5898149bea500f0ebe9c2c08026/",
};
for (const button of document.querySelectorAll("[data-embed]")) {
  button.addEventListener("click", () => {
    const url = externalPlayers[button.dataset.embed];
    const title = button.parentElement.querySelector("h4").textContent;
    const player = document.createElement(url.endsWith(".mp4") ? "video" : "iframe");
    player.src = url;
    if (player instanceof HTMLVideoElement) {
      player.controls = true;
      player.playsInline = true;
      player.preload = "metadata";
      player.setAttribute("aria-label", title);
    } else {
      player.title = title;
      player.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
      player.allowFullscreen = true;
      player.referrerPolicy = "strict-origin-when-cross-origin";
    }
    button.replaceWith(player);
    player.focus();
  });
}

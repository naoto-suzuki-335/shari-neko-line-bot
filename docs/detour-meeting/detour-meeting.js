(() => {
  "use strict";

  const GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxXKswZP441jRweNeKVJmpwH-pIF-tcaqw5xxv1iXm7_OEN9Ormp3NDn9ObkaCraQHm/exec";
  const REQUEST_TIMEOUT_MS = 15000;
  const STORAGE_KEY = "sharineko-detour-last-shop-id";
  const HOTPEPPER_URL_PREFIX = "https://www.hotpepper.jp/";
  const AGAIN_BUTTON_LABEL = "もう一度相談する";
  const LOADING_STATUS = "しゃりねこが寄り道先を探しています…";
  const SOLO_LOADING_STATUS = "ひとりで寄りやすそうな候補を見ています…";
  const PREFERENCE_KEYS = new Set(["counter", "wine", "shochu", "cocktail", "sake"]);
  const PREFERENCE_NOTES = new Map([
    ["counter", "カウンターの記載を手がかりに選びました。"],
    ["wine", "ワイン充実の記載を手がかりに選びました。"],
    ["shochu", "焼酎充実の記載を手がかりに選びました。"],
    ["cocktail", "カクテル充実の記載を手がかりに選びました。"],
    ["sake", "日本酒充実の記載を手がかりに選びました。"]
  ]);
  const LOADING_STATUS_BY_GENRE = new Map([
    ["meal", "ごはんの候補を見ています…"],
    ["cafe", "ひと休みの候補を見ています…"],
    ["drinks", "一杯の候補を見ています…"],
    ["omakase", "しゃりねこ、気まぐれに選んでいます…"]
  ]);
  const STATUS_BOTTOM_GAP = 48;
  const AREA_KEYS = new Set([
    "chigasaki", "fujisawa", "yokohama", "kannai-sakuragicho",
    "kawasaki", "shinagawa", "tokyo-nihombashi"
  ]);
  const GENRE_KEYS = new Set(["meal", "cafe", "drinks", "omakase"]);
  const FRIENDLY_ERROR = "うまく相談できませんでした。少し待ってから、もう一度お試しください。";
  const REROLL_TOP_GAP = 16;
  const CURATED_SHOP_CHANCE = 0.25;
  const CURATED_SHOPS = [
    {
      id: "J001169915",
      area: "kannai-sakuragicho",
      genres: ["meal"],
      name: "イタリアンバル AMIGO 馬車道店",
      genre: "イタリアン・フレンチ",
      address: "神奈川県横浜市中区相生町4-70-2",
      url: "https://www.hotpepper.jp/strJ001169915/",
      counter: true
    },
    {
      id: "J001218484",
      area: "kannai-sakuragicho",
      genres: ["meal", "drinks"],
      name: "CAMPARI",
      genre: "イタリアン・フレンチ",
      address: "神奈川県横浜市中区相生町2-38 佐藤相生ビル1F",
      url: "https://www.hotpepper.jp/strJ001218484/",
      counter: true,
      comment: "ひとりでも寄りやすいカウンター席があります。"
    },
    {
      id: "curated-yokohama-party-gyoza",
      area: "kannai-sakuragicho",
      genres: ["drinks"],
      name: "横浜 PARTY GYOZA",
      genre: "餃子",
      address: "神奈川県横浜市中区相生町3-53 GPビル1F A区画",
      url: "https://tabelog.com/kanagawa/A1401/A140104/14087163/",
      comment: "餃子もワインもおいしいです。"
    },
    {
      id: "curated-trattoria-da-kenzo",
      area: "kannai-sakuragicho",
      genres: ["meal"],
      name: "Trattoria Da KENZO（トラットリア・ダ・ケンゾー）",
      genre: "イタリアン",
      address: "神奈川県横浜市中区相生町5-78 清栄ビル馬車道3F",
      url: "https://tabelog.com/kanagawa/A1401/A140104/14078936/",
      counter: true
    },
    {
      id: "curated-le-bar-a-vin-52-kannai",
      area: "kannai-sakuragicho",
      genres: ["meal", "drinks"],
      name: "Le Bar a Vin 52 関内店",
      genre: "ワインバー",
      address: "神奈川県横浜市中区南仲通1-13 アール・ケープラザ横浜関内1F",
      url: "https://www.lbv52.jp/shops/kannai/index.html"
    },
    {
      id: "curated-shokudo-sezaki",
      area: "kannai-sakuragicho",
      genres: ["meal", "drinks"],
      name: "食堂 せざき",
      genre: "和食・居酒屋",
      address: "神奈川県横浜市中区相生町5-97 第七須賀ビル1F",
      url: "https://tabelog.com/kanagawa/A1401/A140104/14098324/",
      counter: true
    },
    {
      id: "J000696441",
      area: "kannai-sakuragicho",
      genres: ["meal", "drinks"],
      name: "炭火焼鳥専門店 関内 鶏炎",
      genre: "焼き鳥",
      address: "神奈川県横浜市中区常盤町5-69-2",
      url: "https://www.hotpepper.jp/strJ000696441/",
      counter: true
    },
    {
      id: "curated-the-bar-casablanca",
      area: "kannai-sakuragicho",
      genres: ["drinks"],
      name: "ザ・バー・カサブランカ",
      genre: "バー",
      address: "神奈川県横浜市中区相生町5-79 ベルビル馬車道B1F",
      url: "https://tabelog.com/kanagawa/A1401/A140104/14001338/",
      counter: true
    },
    {
      id: "curated-vinoteca-sakura",
      area: "kannai-sakuragicho",
      genres: ["meal"],
      name: "ヴィノテカサクラ",
      genre: "イタリアン",
      address: "神奈川県横浜市中区太田町4-47 コーワ太田町ビル1F",
      url: "https://tabelog.com/kanagawa/A1401/A140104/14002095/",
      counter: true
    },
    {
      id: "curated-osteria-austro",
      area: "kannai-sakuragicho",
      genres: ["meal"],
      name: "オステリア・アウストロ",
      genre: "イタリアン",
      address: "神奈川県横浜市中区北仲通3-34-2 1F",
      url: "https://austro.jp/",
      counter: true
    },
    {
      id: "J000962211",
      area: "kannai-sakuragicho",
      genres: ["meal", "drinks"],
      name: "イタリアワイン＆バール クラッ",
      genre: "イタリアン・ワインバー",
      address: "神奈川県横浜市中区住吉町5-62 篠原ビル1F",
      url: "https://www.hotpepper.jp/strJ000962211/",
      counter: true
    },
    {
      id: "J004492258",
      area: "kannai-sakuragicho",
      genres: ["meal"],
      name: "miiro",
      genre: "イタリアン",
      address: "神奈川県横浜市中区弁天通3-39 ライオンズマンション関内第弍101",
      url: "https://www.hotpepper.jp/strJ004492258/",
      counter: true
    },
    {
      id: "J000053953",
      area: "kawasaki",
      genres: ["meal"],
      name: "モナリザン",
      genre: "イタリアン・フレンチ",
      address: "神奈川県川崎市川崎区東田町4-10",
      url: "https://www.hotpepper.jp/strJ000053953/",
      counter: true
    }
  ];

  const dom = {
    form: document.getElementById("detour-form"),
    genreSelection: document.getElementById("genre-selection"),
    todayPreference: document.getElementById("today-preference"),
    preferenceButtons: Array.from(document.querySelectorAll("[data-preference-key]")),
    consultButton: document.getElementById("consult-button"),
    status: document.getElementById("detour-status"),
    result: document.getElementById("detour-result"),
    credit: document.getElementById("hotpepper-credit"),
    name: document.getElementById("shop-name"),
    comment: document.getElementById("cat-comment"),
    commentEmoji: document.getElementById("cat-comment-emoji"),
    commentText: document.getElementById("cat-comment-text"),
    tags: document.getElementById("feature-tags"),
    preferenceNote: document.getElementById("preference-note"),
    facilityTags: document.getElementById("facility-tags"),
    genre: document.getElementById("shop-genre"),
    distanceLabel: document.getElementById("shop-distance-label"),
    distance: document.getElementById("shop-distance"),
    budget: document.getElementById("shop-budget"),
    address: document.getElementById("shop-address"),
    hoursLabel: document.getElementById("shop-hours-label"),
    hours: document.getElementById("shop-hours"),
    closedLabel: document.getElementById("shop-closed-label"),
    closed: document.getElementById("shop-closed"),
    accessLabel: document.getElementById("shop-access-label"),
    access: document.getElementById("shop-access"),
    link: document.getElementById("shop-link"),
    againButton: document.getElementById("again-button")
  };

  if (Object.values(dom).some((element) => !element) || dom.preferenceButtons.length !== 5) {
    return;
  }
  dom.preferenceButtons.forEach((button) => {
    button.setAttribute("aria-pressed", "false");
  });

  let candidates = [];
  let lastShopId = readLastShopId();
  let selectedGenreKey = "";
  let selectedPreferenceKey = "";
  let searchPreference = emptySearchPreference();
  let activeController = null;
  let isAgainBusy = false;
  let requestGeneration = 0;
  let rerollGeneration = 0;
  const seenCandidateIds = new Set();

  dom.form.addEventListener("submit", handleSubmit);
  dom.form.addEventListener("change", handleFormChange);
  dom.preferenceButtons.forEach((button) => {
    button.addEventListener("click", handlePreferenceClick);
  });
  dom.againButton.addEventListener("click", handleAgain);

  function handleFormChange(event) {
    const input = event.target;
    if (input instanceof HTMLInputElement && ["area", "genre"].includes(input.name)) {
      resetSeenCandidates();
    }
    if (input instanceof HTMLInputElement && input.name === "area" && input.checked) {
      scheduleAreaSelectionScroll();
    } else if (input instanceof HTMLInputElement && input.name === "genre" && input.checked) {
      scheduleSelectionEndScroll();
    }
  }

  function handlePreferenceClick(event) {
    const button = event.currentTarget;
    const preferenceKey = button.dataset.preferenceKey;
    if (!PREFERENCE_KEYS.has(preferenceKey)) {
      return;
    }

    selectedPreferenceKey = selectedPreferenceKey === preferenceKey ? "" : preferenceKey;
    dom.preferenceButtons.forEach((preferenceButton) => {
      preferenceButton.setAttribute(
        "aria-pressed",
        preferenceButton.dataset.preferenceKey === selectedPreferenceKey ? "true" : "false"
      );
    });
    resetSeenCandidates();
  }

  function handleAgain() {
    if (candidates.length === 0 || isAgainBusy) {
      return;
    }

    setAgainButtonBusy(true);
    const generation = ++rerollGeneration;
    try {
      const candidateId = displayRandomCandidate();
      if (candidateId) {
        scheduleRerollResultScroll(generation, candidateId);
      }
    } catch (error) {
      showStatus(FRIENDLY_ERROR);
    } finally {
      setAgainButtonBusy(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const formData = new FormData(dom.form);
    const areaKey = formData.get("area");
    const genreKey = formData.get("genre");
    if (typeof areaKey !== "string" || typeof genreKey !== "string" ||
        !AREA_KEYS.has(areaKey) || !GENRE_KEYS.has(genreKey) ||
        (selectedPreferenceKey !== "" && !PREFERENCE_KEYS.has(selectedPreferenceKey))) {
      showStatus("エリアとジャンルを選んでください。");
      return;
    }

    const preferenceKey = selectedPreferenceKey;
    selectedGenreKey = genreKey;
    resetSeenCandidates();
    rerollGeneration += 1;
    const generation = ++requestGeneration;
    const controller = new AbortController();
    activeController = controller;
    setLoading(true);
    hideResult();
    const loadingStatus = getLoadingStatus(genreKey, preferenceKey);
    showStatus(loadingStatus);
    scheduleStatusScroll(controller, generation, loadingStatus, true);
    candidates = [];

    const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const url = new URL(GAS_ENDPOINT);
      const requestParameters = new URLSearchParams({ areaKey, genreKey });
      if (preferenceKey !== "") {
        requestParameters.set("preferenceKey", preferenceKey);
      }
      url.search = requestParameters.toString();
      const response = await fetch(url.toString(), {
        method: "GET",
        credentials: "omit",
        signal: controller.signal
      });
      if (!response.ok) {
        throw new Error("Request failed");
      }

      const payload = await response.json();
      const validated = validateResponse(payload, areaKey, genreKey, preferenceKey);
      candidates = mergeCuratedShops(validated.candidates, areaKey, genreKey, preferenceKey);
      searchPreference = validated.preference;
      displayRandomCandidate();
      scheduleResultScroll();
    } catch (error) {
      candidates = [];
      searchPreference = emptySearchPreference();
      hideResult();
      showStatus(FRIENDLY_ERROR);
      scheduleStatusScroll(controller, generation, FRIENDLY_ERROR);
    } finally {
      window.clearTimeout(timeoutId);
      if (activeController === controller) {
        activeController = null;
        setLoading(false);
        setAgainButtonBusy(false);
      }
    }
  }

  function mergeCuratedShops(apiCandidates, areaKey, genreKey, preferenceKey) {
    const result = new Map(apiCandidates.map((candidate) => [candidate.id, candidate]));
    for (const shop of CURATED_SHOPS) {
      if (shop.area !== areaKey || (genreKey !== "omakase" && !shop.genres.includes(genreKey))) {
        continue;
      }
      const match = result.get(shop.id) || apiCandidates.find((candidate) =>
        normalizeShopName(candidate.name) === normalizeShopName(shop.name)
      );
      if (match) {
        result.set(match.id, {
          ...match,
          candidateSource: preferenceKey === "counter" && shop.counter ? "priority" : match.candidateSource,
          curated: true,
          comment: shop.comment
        });
        continue;
      }
      if (preferenceKey && !(preferenceKey === "counter" && shop.counter)) {
        continue;
      }
      result.set(shop.id, {
        ...shop,
        genre: { name: shop.genre },
        distanceMeters: null,
        budget: "予算情報なし",
        openingHours: "",
        closed: "",
        access: "",
        facilityTags: shop.counter ? ["カウンター席あり"] : [],
        candidateSource: preferenceKey === "counter" ? "priority" : "",
        curated: true,
        fromApi: false
      });
    }
    return [...result.values()];
  }

  function normalizeShopName(name) {
    return name.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  }

  function validateResponse(payload, requestedArea, requestedGenre, requestedPreferenceKey) {
    if (!isPlainObject(payload) || payload.ok !== true ||
        !matchesSelection(payload.area, requestedArea) ||
        !matchesSelection(payload.genre, requestedGenre) ||
        !Array.isArray(payload.candidates) || payload.candidates.length === 0) {
      throw new Error("Invalid response");
    }

    return Object.freeze({
      candidates: payload.candidates.map(validateCandidate),
      preference: validateSearchPreference(
        payload.preference,
        payload.capabilities,
        requestedPreferenceKey
      )
    });
  }

  function validateSearchPreference(preference, capabilities, requestedPreferenceKey) {
    const requested = requestedPreferenceKey !== "";
    if ((preference === undefined || preference === null) &&
        (capabilities === undefined || capabilities === null)) {
      return Object.freeze({
        requested,
        key: "",
        expanded: false,
        known: false,
        supplementSupported: false,
        noteSupported: false
      });
    }
    if (!isPlainObject(capabilities) || capabilities.counterPriority !== true ||
        !isPlainObject(preference) ||
        typeof preference.requested !== "boolean" ||
        typeof preference.expanded !== "boolean" ||
        preference.requested !== requested ||
        (!preference.requested && preference.expanded)) {
      throw new Error("Invalid preference response");
    }

    const todayPreferenceSupported = capabilities.todayPreference === true &&
      capabilities.preferencePrioritySupplement === true;
    if (todayPreferenceSupported &&
        (typeof preference.key !== "string" || preference.key !== requestedPreferenceKey ||
          (preference.key !== "" && !PREFERENCE_KEYS.has(preference.key)))) {
      throw new Error("Invalid preference key response");
    }
    return Object.freeze({
      requested: preference.requested,
      key: todayPreferenceSupported ? preference.key : "",
      expanded: preference.expanded,
      known: true,
      supplementSupported: todayPreferenceSupported ||
        capabilities.counterPrioritySupplement === true,
      noteSupported: todayPreferenceSupported
    });
  }

  function emptySearchPreference() {
    return Object.freeze({
      requested: false,
      key: "",
      expanded: false,
      known: false,
      supplementSupported: false,
      noteSupported: false
    });
  }

  function matchesSelection(value, requestedKey) {
    if (value === requestedKey) {
      return true;
    }
    return isPlainObject(value) && value.key === requestedKey;
  }

  function validateCandidate(candidate) {
    if (!isPlainObject(candidate)) {
      throw new Error("Invalid candidate");
    }

    if (!isPlainObject(candidate.genre) || !isPlainObject(candidate.budget)) {
      throw new Error("Invalid candidate details");
    }

    const genreCode = requiredText(candidate.genre.code);
    const genreName = requiredText(candidate.genre.name);
    const budgetName = optionalText(candidate.budget.name);
    const budgetAverage = optionalText(candidate.budget.average);
    const budget = budgetName || budgetAverage || "予算情報なし";
    const openingHours = meaningfulOptionalText(candidate.openingHours);
    const closed = meaningfulOptionalText(candidate.closed);
    const access = meaningfulOptionalText(candidate.access);
    const facilityTags = validateFacilityTags(candidate.featureTags);
    const candidateSource = validateCandidateSource(candidate.candidateSource);
    if (typeof candidate.distanceMeters !== "number" ||
        !Number.isFinite(candidate.distanceMeters) || candidate.distanceMeters < 0) {
      throw new Error("Invalid distance");
    }

    const normalized = {
      id: requiredText(candidate.id),
      name: requiredText(candidate.name),
      genre: Object.freeze({ code: genreCode, name: genreName }),
      distanceMeters: candidate.distanceMeters,
      budget,
      hasBudget: budgetName !== "" || budgetAverage !== "",
      address: requiredText(candidate.address),
      openingHours,
      closed,
      access,
      facilityTags,
      candidateSource,
      url: requiredText(candidate.url)
    };
    if (!isAllowedShopUrl(normalized.url)) {
      throw new Error("Invalid shop URL");
    }
    return Object.freeze(normalized);
  }

  function validateCandidateSource(source) {
    if (source === undefined || source === null) {
      return "";
    }
    if (source !== "priority" && source !== "supplement") {
      throw new Error("Invalid candidate source");
    }
    return source;
  }

  function validateFacilityTags(tags) {
    if (tags === undefined || tags === null) {
      return Object.freeze([]);
    }
    if (!Array.isArray(tags) || tags.length > 2) {
      throw new Error("Invalid candidate feature tags");
    }
    const normalized = tags.map((tag) => {
      const text = meaningfulOptionalText(tag);
      if (!text || text.length > 40) {
        throw new Error("Invalid candidate feature tag");
      }
      return text;
    });
    if (new Set(normalized).size !== normalized.length) {
      throw new Error("Duplicate candidate feature tag");
    }
    return Object.freeze(normalized);
  }

  function buildFeatureTags(candidate) {
    let distanceTag;
    if (candidate.distanceMeters === null) {
      distanceTag = "";
    } else if (candidate.distanceMeters <= 300) {
      distanceTag = "300m以内";
    } else if (candidate.distanceMeters <= 500) {
      distanceTag = "500m以内";
    } else if (candidate.distanceMeters <= 1000) {
      distanceTag = "1km以内";
    } else {
      distanceTag = "少し歩きます";
    }

    const tags = distanceTag ? [distanceTag] : [];
    const genreName = candidate.genre.name.trim();
    if (genreName.length <= 20) {
      tags.push(genreName);
    }
    if (candidate.hasBudget) {
      tags.push("予算目安あり");
    }
    return Array.from(new Set(tags)).slice(0, 3);
  }

  function stableHash(value) {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function buildCatComment(candidate, genreKey) {
    if (candidate.comment) {
      return candidate.comment;
    }
    if (candidate.distanceMeters === null) {
      return "きょうは、こちらに寄ってみませんか。";
    }
    const pool = [];
    if (candidate.distanceMeters <= 300) {
      pool.push(
        "近めです。寄り道の足どりも軽めです。",
        "すぐそこ寄りです。ふらりと向かえそうです。",
        "近さは十分です。あとは気分の会議です。",
        "この距離なら、寄り道も軽やかです。"
      );
    } else if (candidate.distanceMeters <= 500) {
      pool.push(
        "ほどよく近めです。するっと向かえそうです。",
        "軽く歩いて、寄り道会議の続きです。",
        "遠すぎません。ゆるりと向かえる距離です。",
        "ほどよい距離です。気分が向けば出発です。"
      );
    } else if (candidate.distanceMeters <= 1000) {
      pool.push(
        "少し歩けば到着です。寄り道向きかもです。",
        "歩ける距離です。のんびり向かいますか。",
        "少し足をのばして、寄り道してみますか。",
        "散歩を兼ねるなら、ちょうどよさそうです。"
      );
    } else {
      pool.push(
        "少し歩きます。のんびり向かう寄り道です。",
        "足をのばして、ゆるりと向かう候補です。",
        "ちょっと遠めです。時間とも相談しましょう。",
        "小さな遠足気分で、候補に残しておきます。"
      );
    }

    const genreComments = {
      meal: [
        "お腹の会議は、こちらを推しています。",
        "今日はしっかり食べる方向でどうでしょう。",
        "ごはんの気分なら、候補に残します。"
      ],
      cafe: [
        "ひと息候補として、そっと置いておきます。",
        "少し休む会議なら、こちらも候補です。",
        "カフェ時間の候補に、そっと加えておきます。"
      ],
      drinks: [
        "一杯寄る余白、残っていますか。",
        "帰る前に少しだけ、という案です。",
        "今夜の寄り道候補に、そっと入れます。"
      ],
      omakase: [
        "今日は幅広めに、候補を出しました。",
        "しゃりねこ裁量で、こちらを選びました。",
        "おまかせ会議の候補は、こちらです。"
      ]
    };
    if (Object.prototype.hasOwnProperty.call(genreComments, genreKey)) {
      pool.push(...genreComments[genreKey]);
    }

    if (candidate.hasBudget) {
      pool.push(
        "予算の目安ありです。お財布と小さく相談です。",
        "予算を眺めつつ、ゆっくり決めますか。"
      );
    }

    pool.push(
      "今日の候補はこちらです。ひとまず眺めます。",
      "寄り道会議、こちらも議題に入れます。",
      "決めきれない時間も、寄り道のうちです。"
    );
    const key = `${candidate.id}|${genreKey}`;
    return pool[stableHash(key) % pool.length];
  }

  function buildCatCommentEmoji(candidate, genreKey) {
    if (genreKey === "meal") {
      return "🍚";
    }
    if (genreKey === "cafe") {
      return "☕";
    }
    if (genreKey === "drinks") {
      const drinksEmoji = ["🍺", "🍷"];
      const key = `${candidate.id}|${genreKey}|emoji`;
      return drinksEmoji[stableHash(key) % drinksEmoji.length];
    }
    return "🐈";
  }

  function requiredText(value) {
    if (typeof value !== "string" || value.trim() === "") {
      throw new Error("Missing text");
    }
    return value.trim();
  }

  function optionalText(value) {
    if (value === undefined || value === null || value === "") {
      return "";
    }
    return requiredText(value);
  }

  function meaningfulOptionalText(value) {
    const text = optionalText(value);
    return ["未確認", "不明", "情報なし"].includes(text) ? "" : text;
  }

  function isAllowedShopUrl(value) {
    try {
      const url = new URL(value);
      return value.startsWith(HOTPEPPER_URL_PREFIX) &&
        url.protocol === "https:" && url.hostname === "www.hotpepper.jp";
    } catch (error) {
      return false;
    }
  }

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function scheduleAreaSelectionScroll() {
    scheduleScroll(scrollAreaSelectionIfNeeded);
  }

  function scheduleSelectionEndScroll() {
    scheduleScroll(scrollSelectionEndIfNeeded);
  }

  function scheduleStatusScroll(controller, generation, message, requireActiveRequest = false) {
    scheduleScroll(() => {
      if (generation !== requestGeneration || dom.status.textContent !== message) {
        return;
      }
      if (requireActiveRequest && activeController !== controller) {
        return;
      }
      scrollStatusIfNeeded();
    });
  }

  function scheduleResultScroll() {
    scheduleScroll(scrollResultIfNeeded);
  }

  function scheduleRerollResultScroll(generation, candidateId) {
    scheduleScroll(() => {
      if (generation !== rerollGeneration || dom.result.hidden ||
          lastShopId !== candidateId) {
        return;
      }
      scrollRerollResultIfNeeded();
    });
  }

  function scheduleScroll(scroll) {
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(scroll);
      return;
    }
    scroll();
  }

  function scrollAreaSelectionIfNeeded() {
    const genreRect = dom.genreSelection.getBoundingClientRect();
    const statusRect = dom.status.getBoundingClientRect();
    const viewport = getViewportBounds();
    if (!viewport) {
      return;
    }

    const controlsRect = {
      top: genreRect.top,
      bottom: statusRect.bottom,
      height: statusRect.bottom - genreRect.top
    };
    if (controlsRect.height <= viewport.height) {
      scrollRectIfNeeded(controlsRect, viewport);
      return;
    }
    scrollIfNeeded(dom.genreSelection);
  }

  function scrollSelectionEndIfNeeded() {
    const preferenceRect = dom.todayPreference.getBoundingClientRect();
    const statusRect = dom.status.getBoundingClientRect();
    const viewport = getViewportBounds();
    if (!viewport) {
      return;
    }

    scrollRectIfNeeded({
      top: preferenceRect.top,
      bottom: statusRect.bottom,
      height: statusRect.bottom - preferenceRect.top
    }, viewport);
  }

  function scrollStatusIfNeeded() {
    const statusRect = dom.status.getBoundingClientRect();
    const viewport = getConservativeViewportBounds();
    if (!viewport) {
      return;
    }

    const distance = statusRect.bottom + STATUS_BOTTOM_GAP - viewport.bottom;
    if (Number.isFinite(distance) && distance >= 1) {
      scrollByDistance(distance);
    }
  }

  function scrollResultIfNeeded() {
    const resultRect = dom.result.getBoundingClientRect();
    const bottom = dom.credit.hidden ? resultRect.bottom : dom.credit.getBoundingClientRect().bottom;
    const viewport = getViewportBounds();
    if (!viewport) {
      return;
    }

    const resultAndCreditRect = {
      top: resultRect.top,
      bottom,
      height: bottom - resultRect.top
    };
    if (resultAndCreditRect.height <= viewport.height) {
      scrollRectIfNeeded(resultAndCreditRect, viewport);
      return;
    }
    scrollIfNeeded(dom.result);
  }

  function scrollRerollResultIfNeeded() {
    const nameRect = dom.name.getBoundingClientRect();
    const viewport = getConservativeViewportBounds();
    if (!viewport) {
      return;
    }

    const preferredTop = viewport.top + REROLL_TOP_GAP;
    if (nameRect.top >= preferredTop && nameRect.bottom <= viewport.bottom) {
      return;
    }

    const distance = nameRect.top - preferredTop;
    if (Number.isFinite(distance) && Math.abs(distance) >= 1) {
      scrollByDistance(distance);
    }
  }

  function scrollIfNeeded(target, bottomGap = 0) {
    if (!target || target.hidden || typeof target.getBoundingClientRect !== "function") {
      return;
    }

    const targetRect = target.getBoundingClientRect();
    const rect = bottomGap > 0
      ? {
          top: targetRect.top,
          bottom: targetRect.bottom + bottomGap,
          height: targetRect.height + bottomGap
        }
      : targetRect;
    const viewport = getViewportBounds();
    if (!viewport) {
      return;
    }
    scrollRectIfNeeded(rect, viewport);
  }

  function getViewportBounds() {
    const viewport = window.visualViewport;
    const viewportTop = viewport && Number.isFinite(viewport.offsetTop) ? viewport.offsetTop : 0;
    const viewportHeight = viewport && Number.isFinite(viewport.height)
      ? viewport.height
      : window.innerHeight;
    if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) {
      return null;
    }
    return {
      top: viewportTop,
      bottom: viewportTop + viewportHeight,
      height: viewportHeight
    };
  }

  function getConservativeViewportBounds() {
    const viewport = window.visualViewport;
    const viewportTop = viewport && Number.isFinite(viewport.offsetTop) ? viewport.offsetTop : 0;
    const heights = [];
    if (viewport && Number.isFinite(viewport.height) && viewport.height > 0) {
      heights.push(viewport.height);
    }
    if (Number.isFinite(window.innerHeight) && window.innerHeight > 0) {
      heights.push(window.innerHeight);
    }
    if (heights.length === 0) {
      return null;
    }

    const viewportHeight = Math.min(...heights);
    return {
      top: viewportTop,
      bottom: viewportTop + viewportHeight,
      height: viewportHeight
    };
  }

  function scrollRectIfNeeded(rect, viewport) {
    let distance = 0;
    if (rect.height > viewport.height) {
      distance = rect.top - viewport.top;
    } else if (rect.top < viewport.top) {
      distance = rect.top - viewport.top;
    } else if (rect.bottom > viewport.bottom) {
      distance = rect.bottom - viewport.bottom;
    }
    if (!Number.isFinite(distance) || Math.abs(distance) < 1) {
      return;
    }

    scrollByDistance(distance);
  }

  function scrollByDistance(distance) {
    const reduceMotion = typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = reduceMotion ? "auto" : "smooth";
    try {
      window.scrollBy({ top: distance, left: 0, behavior });
    } catch (error) {
      try {
        window.scrollBy(0, distance);
      } catch (fallbackError) {
        try {
          window.scrollTo(window.scrollX, window.scrollY + distance);
        } catch (ignoredError) {
          // 自動スクロールだけを中止し、既存処理は継続する。
        }
      }
    }
  }

  function getLoadingStatus(genreKey, preferenceKey) {
    if (preferenceKey === "counter") {
      return SOLO_LOADING_STATUS;
    }
    return LOADING_STATUS_BY_GENRE.get(genreKey) || LOADING_STATUS;
  }

  function displayRandomCandidate() {
    const available = getAvailableCandidates();
    const curated = available.filter((candidate) => candidate.curated);
    const regular = available.filter((candidate) => !candidate.curated);
    const pool = curated.length && regular.length
      ? (Math.random() < CURATED_SHOP_CHANCE ? curated : regular)
      : available;
    const candidate = pool[Math.floor(Math.random() * pool.length)];
    if (!candidate) {
      hideResult();
      showStatus(FRIENDLY_ERROR);
      return "";
    }

    dom.name.textContent = candidate.name;
    dom.genre.textContent = candidate.genre.name;
    setOptionalDetail(dom.distanceLabel, dom.distance,
      candidate.distanceMeters === null ? "" : `${candidate.distanceMeters}m`);
    dom.budget.textContent = candidate.budget;
    dom.address.textContent = candidate.address;
    setOptionalDetail(dom.hoursLabel, dom.hours, candidate.openingHours);
    setOptionalDetail(dom.closedLabel, dom.closed, candidate.closed);
    setOptionalDetail(dom.accessLabel, dom.access, candidate.access);
    dom.link.href = candidate.url;
    dom.credit.hidden = candidate.fromApi === false;
    dom.commentEmoji.textContent = buildCatCommentEmoji(candidate, selectedGenreKey);
    dom.commentText.textContent = buildCatComment(candidate, selectedGenreKey);
    dom.comment.hidden = false;
    dom.tags.replaceChildren();
    const fragment = document.createDocumentFragment();
    buildFeatureTags(candidate).forEach((tag) => {
      const item = document.createElement("li");
      item.className = "feature-tag";
      item.textContent = tag;
      fragment.appendChild(item);
    });
    dom.tags.appendChild(fragment);
    dom.tags.hidden = dom.tags.childElementCount === 0;
    dom.preferenceNote.textContent = getPreferenceNote(searchPreference, candidate);
    dom.preferenceNote.hidden = dom.preferenceNote.textContent === "";
    dom.facilityTags.replaceChildren();
    const facilityFragment = document.createDocumentFragment();
    candidate.facilityTags.forEach((tag) => {
      const item = document.createElement("li");
      item.className = "feature-tag";
      item.textContent = tag;
      facilityFragment.appendChild(item);
    });
    dom.facilityTags.appendChild(facilityFragment);
    dom.facilityTags.hidden = dom.facilityTags.childElementCount === 0;
    dom.result.hidden = false;
    seenCandidateIds.add(candidate.id);
    lastShopId = candidate.id;
    writeLastShopId(lastShopId);
    showStatus("このお店はいかがでしょうか。");
    return candidate.id;
  }

  function getAvailableCandidates() {
    const isSelectable = (candidate) =>
      !seenCandidateIds.has(candidate.id) &&
      (candidates.length === 1 || candidate.id !== lastShopId);
    const priorityCandidates = candidates.filter((candidate) =>
      candidate.candidateSource === "priority" && isSelectable(candidate)
    );
    if (priorityCandidates.length > 0) {
      return priorityCandidates;
    }

    const otherCandidates = candidates.filter((candidate) =>
      candidate.candidateSource !== "priority" && isSelectable(candidate)
    );
    if (otherCandidates.length > 0) {
      return otherCandidates;
    }

    resetSeenCandidates();
    const resetPriorityCandidates = candidates.filter((candidate) =>
      candidate.candidateSource === "priority" &&
      (candidates.length === 1 || candidate.id !== lastShopId)
    );
    if (resetPriorityCandidates.length > 0) {
      return resetPriorityCandidates;
    }
    return candidates.length > 1
      ? candidates.filter((candidate) => candidate.id !== lastShopId)
      : candidates;
  }

  function getPreferenceNote(preference, candidate) {
    if (!preference.known || !preference.requested || !candidate.candidateSource) {
      return "";
    }
    if (candidate.candidateSource === "supplement") {
      return preference.supplementSupported ? "候補を少し広げて選びました。" : "";
    }
    if (candidate.candidateSource !== "priority" || !preference.noteSupported) {
      return "";
    }
    return PREFERENCE_NOTES.get(preference.key) || "";
  }

  function resetSeenCandidates() {
    seenCandidateIds.clear();
  }

  function setOptionalDetail(label, valueElement, value) {
    valueElement.textContent = value;
    const hidden = value === "";
    label.hidden = hidden;
    valueElement.hidden = hidden;
  }

  function hideResult() {
    dom.result.hidden = true;
    dom.credit.hidden = false;
    dom.name.textContent = "";
    dom.commentEmoji.textContent = "";
    dom.commentText.textContent = "";
    dom.comment.hidden = true;
    dom.tags.replaceChildren();
    dom.tags.hidden = true;
    dom.preferenceNote.textContent = "";
    dom.preferenceNote.hidden = true;
    dom.facilityTags.replaceChildren();
    dom.facilityTags.hidden = true;
    dom.genre.textContent = "";
    setOptionalDetail(dom.distanceLabel, dom.distance, "");
    dom.budget.textContent = "";
    dom.address.textContent = "";
    setOptionalDetail(dom.hoursLabel, dom.hours, "");
    setOptionalDetail(dom.closedLabel, dom.closed, "");
    setOptionalDetail(dom.accessLabel, dom.access, "");
    dom.link.removeAttribute("href");
  }

  function setLoading(isLoading) {
    dom.consultButton.disabled = isLoading;
    dom.form.querySelectorAll("input").forEach((input) => {
      input.disabled = isLoading;
    });
    dom.preferenceButtons.forEach((button) => {
      button.disabled = isLoading;
    });
  }

  function setAgainButtonBusy(isBusy) {
    isAgainBusy = isBusy;
    dom.againButton.classList.toggle("is-busy", isBusy);
    if (isBusy) {
      dom.againButton.setAttribute("aria-disabled", "true");
      dom.againButton.textContent = "選んでいます…";
      return;
    }
    dom.againButton.removeAttribute("aria-disabled");
    dom.againButton.textContent = AGAIN_BUTTON_LABEL;
  }

  function showStatus(message) {
    dom.status.textContent = message;
  }

  function readLastShopId() {
    try {
      return window.sessionStorage.getItem(STORAGE_KEY) || "";
    } catch (error) {
      return "";
    }
  }

  function writeLastShopId(shopId) {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, shopId);
    } catch (error) {
      // Storage is optional; the in-memory value still prevents an immediate repeat.
    }
  }
})();

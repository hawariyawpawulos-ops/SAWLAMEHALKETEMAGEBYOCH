(() => {
  const language = new URLSearchParams(window.location.search).get("lang");
  if (!["am", "gofigna"].includes(language)) return;

  const translations = window.siteAmharic;
  const gofignaTranslations = window.siteGofigna;
  const activeTranslations =
    language === "gofigna" ? gofignaTranslations : translations;
  if (!activeTranslations) {
    console.error("Translation dictionary did not load.");
    return;
  }

  const translate = (value) => {
    if (activeTranslations[value]) return activeTranslations[value];
    let translated = value.replace(
      / ETB$/,
      ` ${activeTranslations.ETB || "ETB"}`,
    );
    if (language === "gofigna") {
      const fallbacks = [
        ["Taxpayer", "Gibira qanxxiya"],
        ["License", "Paattiyo xaafiya"],
        ["TIN", "TIN"],
        ["Owner", "Wogaraa"],
        ["Category", "Shaahuwaa"],
        ["Organization", "Oosetta"],
        ["Phone", "Bilbila"],
        ["Payment", "Qanxxuwa"],
        ["Receipt", "Xaafiya"],
        ["Official", "Ammanettiya"],
        ["Method", "Ogge"],
        ["Date", "Gallassi"],
      ];
      for (const [source, target] of fallbacks) {
        translated = translated.replace(
          new RegExp(`\\b${source}\\b`, "gi"),
          target,
        );
      }
    }
    return translated;
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement.closest('[translate="no"]')) continue;
    const original = node.nodeValue;
    const trimmed = original.trim();
    if (!trimmed) continue;
    const start = original.indexOf(trimmed);
    const translated = translate(trimmed);
    if (translated !== trimmed) {
      node.nodeValue =
        original.slice(0, start) +
        translated +
        original.slice(start + trimmed.length);
    }
  }

  document.querySelectorAll("[alt], [title], [aria-label]").forEach((element) => {
    ["alt", "title", "aria-label"].forEach((attribute) => {
      const value = element.getAttribute(attribute);
      if (value) element.setAttribute(attribute, translate(value));
    });
  });

  const cardTitle = document.title.match(/^(.*) ID Card$/);
  document.title = cardTitle
    ? `${activeTranslations["ID Card"] || "ID Card"} ${cardTitle[1]}`
    : translate(document.title);
  document.documentElement.lang = language === "gofigna" ? "gof" : "am";
})();

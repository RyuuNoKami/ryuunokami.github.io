function readMessage(messages, key) {
  return key.split(".").reduce((value, segment) => value?.[segment], messages);
}

function normalizeAttributeBindings(value) {
  return value
    .split(";")
    .map((binding) => binding.trim())
    .filter(Boolean)
    .map((binding) => {
      const separatorIndex = binding.indexOf(":");
      if (separatorIndex === -1) return null;

      return {
        attribute: binding.slice(0, separatorIndex).trim(),
        key: binding.slice(separatorIndex + 1).trim(),
      };
    })
    .filter(Boolean);
}

export function applyI18n(messages, { documentRef = document, locale } = {}) {
  if (locale) {
    documentRef.documentElement.lang = locale;
  }

  const title = readMessage(messages, "meta.title");
  if (typeof title === "string") {
    documentRef.title = title;
  }

  documentRef.querySelectorAll("[data-i18n]").forEach((element) => {
    const value = readMessage(messages, element.dataset.i18n);
    if (typeof value === "string") {
      element.textContent = value;
    }
  });

  documentRef.querySelectorAll("[data-i18n-attr]").forEach((element) => {
    normalizeAttributeBindings(element.dataset.i18nAttr).forEach(({ attribute, key }) => {
      const value = readMessage(messages, key);
      if (typeof value === "string") {
        element.setAttribute(attribute, value);
      }
    });
  });
}

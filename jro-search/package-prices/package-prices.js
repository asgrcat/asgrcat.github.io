(() => {
  const get = (id) => document.getElementById("pm-" + id);
  const statistics = ["median", "min", "max"];
  const number = new Intl.NumberFormat("ja-JP");
  const compact = new Intl.NumberFormat("ja-JP", {maximumFractionDigits: 2});
  const dateFormat = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit"
  });

  function sendAnalyticsEvent(event, parameters) {
    if (typeof window.gtag === "function") window.gtag("event", event, parameters);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function compactPrice(value) {
    if (value >= 1e9) return compact.format(value / 1e9) + " G";
    if (value >= 1e6) return compact.format(value / 1e6) + " M";
    if (value >= 1e3) return compact.format(value / 1e3) + " K";
    return number.format(value);
  }

  function packageRecord(pkg, group, items) {
    const edition = pkg.key.match(/\d+(?:st|nd|rd|th)?/)?.[0] ?? pkg.label;
    const short = group.key === "summer" ? "サマー " + edition : edition + " アニバーサリー";
    const contents = pkg.item_ids.map((id) => items[id]);
    const priced = contents.filter((item) => item.prices !== null);
    const totals = statistics.map((key) => priced.reduce((sum, item) => sum + item.prices[key], 0));
    return {...pkg, edition, short, contents, priced: priced.length, totals};
  }

  function moneyCells(values) {
    return statistics.map((stat, index) => {
      const className = "pm-money pm-number" + (stat === "median" ? " pm-median" : "");
      return element("td", className, values ? number.format(values[index]) : "—");
    });
  }

  function renderMarket(snapshot) {
    const groups = snapshot.groups.map((group) => ({
      label: group.label,
      packages: group.packages.map((pkg) => packageRecord(pkg, group, snapshot.items)),
    }));
    const packages = groups.flatMap((group) => group.packages);
    const byKey = new Map(packages.map((pkg) => [pkg.key, pkg]));
    const selected = new Set(groups.flatMap((group) => [...group.packages]
      .sort((a, b) => Number.parseInt(b.edition, 10) - Number.parseInt(a.edition, 10))
      .slice(0, 4)
      .map((pkg) => pkg.key)));
    let active = selected.values().next().value;
    const picker = get("picker");
    const bars = get("bars");

    const largest = Math.max(1, ...packages.map((pkg) => pkg.totals[0]));
    const magnitude = 10 ** Math.floor(Math.log10(largest / 4));
    const step = Math.max(1, [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= largest / 4) * magnitude);
    const maximum = step * 4;
    get("axis").replaceChildren(...Array.from({length: 5}, (_, index) =>
      element("span", "", compactPrice(step * index))
    ));

    for (const group of groups) {
      const fieldset = element("fieldset", "package-filter-group");
      const options = element("div", "package-filter-group-body");
      for (const pkg of group.packages) {
        const label = element("label", "pm-choice");
        const control = element("input");
        control.type = "checkbox";
        control.value = pkg.key;
        control.checked = selected.has(pkg.key);
        control.setAttribute("aria-label", pkg.label);
        label.append(control, element("span", "", pkg.edition));
        options.append(label);
      }
      fieldset.append(element("legend", "filter-subheading", group.label), options);
      picker.append(fieldset);
    }

    function renderDetails() {
      const pkg = byKey.get(active);
      get("details").hidden = !pkg;
      for (const button of bars.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(active === button.dataset.package));
      }
      if (!pkg) return;

      const missing = pkg.contents.length - pkg.priced;
      get("detail-title").textContent = pkg.label;
      const coverage = get("detail-coverage");
      coverage.textContent = missing
        ? "全" + pkg.contents.length + "種中" + pkg.priced + "種の価格 · 取引データなし " + missing + "種"
        : "";
      coverage.hidden = missing === 0;

      const rows = [...pkg.contents].sort((a, b) => (b.prices?.median ?? -1) - (a.prices?.median ?? -1)).map((item) => {
        const row = element("tr");
        const label = element("td");
        label.append(element("span", "pm-item-name", item.name));
        if (item.positions.length > 0) label.append(element("span", "pm-position", item.positions.join("・")));
        if (item.prices === null) label.append(element("span", "pm-muted pm-position", "取引データなし"));
        row.append(label, ...moneyCells(item.prices ? statistics.map((key) => item.prices[key]) : null));
        return row;
      });
      get("items").replaceChildren(...rows);

      const footerRow = element("tr");
      const totalHeading = element("th", "", missing ? "価格がある分の小計" : "各単価の合計");
      totalHeading.scope = "row";
      footerRow.append(totalHeading, ...moneyCells(pkg.priced > 0 ? pkg.totals : null));
      get("totals").replaceChildren(footerRow);
    }

    function render() {
      const visible = packages.filter((pkg) => selected.has(pkg.key)).sort((a, b) => b.totals[0] - a.totals[0]);
      if (!selected.has(active)) active = visible[0]?.key;
      get("empty").hidden = visible.length > 0;
      get("plot").hidden = visible.length === 0;

      bars.replaceChildren(...visible.map((pkg) => {
        const price = pkg.totals[0];
        const isComplete = pkg.priced === pkg.contents.length;
        const coverage = isComplete ? ""
          : pkg.priced > 0 ? pkg.priced + "/" + pkg.contents.length + "種の小計" : "取引データなし";
        const button = element("button", "pm-bar-row");
        button.type = "button";
        button.dataset.package = pkg.key;
        const readout = pkg.priced > 0 ? number.format(price) + " Zeny" : "価格データなし";
        button.setAttribute("aria-label", [pkg.label, readout, coverage].filter(Boolean).join("、"));

        const label = element("span", "pm-bar-label", pkg.short);
        if (coverage) label.append(element("span", "pm-coverage pm-muted pm-warning", coverage));
        const mark = element("span", "pm-mark");
        mark.style.setProperty("--bar-width", (price / maximum * 100) + "%");
        mark.setAttribute("aria-hidden", "true");
        button.append(label, mark, element("span", "pm-bar-value pm-number", pkg.priced > 0 ? compactPrice(price) : "—"));
        return button;
      }));
      renderDetails();
    }

    picker.addEventListener("change", (event) => {
      const control = event.target;
      if (control.checked) {
        selected.add(control.value);
        active = control.value;
      } else {
        selected.delete(control.value);
      }
      render();
      sendAnalyticsEvent("filter_change", {
        filter_group: "package",
        filter_value: control.value,
        filter_label: control.getAttribute("aria-label"),
        filter_action: control.checked ? "add" : "remove",
        result_count: selected.size,
      });
    });

    bars.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-package]");
      if (!button) return;
      active = button.dataset.package;
      renderDetails();
      sendAnalyticsEvent("package_price_detail_click", {
        package_key: active,
        package_label: byKey.get(active).label,
        result_count: selected.size,
      });
    });

    const updated = get("updated");
    updated.dateTime = snapshot.updated_at;
    updated.textContent = "取得 " + dateFormat.format(new Date(snapshot.updated_at)) + " JST";
    render();
    updated.hidden = false;
    get("status").hidden = true;
    get("workspace").hidden = false;
  }

  fetch("./snapshot.json", {cache: "no-cache"})
    .then((response) => {
      if (!response.ok) throw new Error("Price snapshot is unavailable");
      return response.json();
    })
    .then(renderMarket)
    .catch(() => {
      get("status").textContent = "相場データを読み込めませんでした。時間をおいてページを再読み込みしてください。";
    });
})();

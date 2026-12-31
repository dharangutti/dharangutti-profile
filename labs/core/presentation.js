export function element(tag, content) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  return node;
}

const number = new Intl.NumberFormat("en", { maximumSignificantDigits: 7 });
export function format(value) {
  if (value === null) return "Undefined";
  if (typeof value !== "number") return value;
  if (value && (Math.abs(value) < 0.0001 || Math.abs(value) >= 1e9)) return value.toExponential(5);
  return number.format(value);
}

export function table({ title, columns, rows }) {
  const container = element("div");
  container.className = "scroll";
  container.tabIndex = 0;
  container.setAttribute("role", "region");
  container.setAttribute("aria-label", title);
  const table = element("table");
  table.createCaption().textContent = title;
  const head = table.createTHead().insertRow();
  for (const col of columns) {
    const th = element("th", col);
    th.scope = "col";
    head.append(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    row.forEach((value, i) => {
      const cell = element(i ? "td" : "th", format(value));
      if (!i) cell.scope = "row";
      tr.append(cell);
    });
  }
  container.append(table);
  return container;
}

function svg(tag, attributes, content) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  if (content !== undefined) node.textContent = content;
  return node;
}

// An accessible data table always accompanies the graphic, including coincident lines.
export function plot(chart) {
  const { columns, rows, title, unit } = chart;
  const figure = element("figure");
  const caption = element("figcaption", title + " (" + unit + ")");
  const legend = element("div");
  legend.className = "legend";
  const width = Math.max(290, Math.floor(document.querySelector("#plot").clientWidth));
  const left = 74,
    right = width - 38;
  const graphic = svg("svg", {
    viewBox: "0 0 " + width + " 256",
    role: "img",
    "aria-label": caption.textContent + ". Values in the sweep table below.",
  });
  // Regular samples can be interleaved with the exact controls and switching
  // points. Plot their numeric abscissae, preserving discontinuities.
  const limits = new Map(chart.leftLimits?.map((row) => [row[0], row]));
  const points = rows.flatMap((row, index) => {
    if (chart.stepAfter && index) return [[rows[index - 1][0], ...row.slice(1)], row];
    const before = limits.get(row[0]);
    return before && index ? [before, row] : [row];
  });
  const values = points.flatMap((row) => row.slice(1));
  if (chart.uncertainty)
    chart.uncertainty.forEach((u, i) => {
      if (u !== null) values.push(rows[i][2] - u, rows[i][2] + u);
    });
  const min = Math.min(0, ...values),
    max = Math.max(0, ...values);
  const y = (n) => 198 - (179 * (n - min)) / (max - min || 1);
  const start = rows[0][0],
    end = rows.at(-1)[0];
  const x = (n) => left + ((right - left) * (n - start)) / (end - start);
  for (let i = 0; i <= 4; i++) {
    const value = min + (i * (max - min || 1)) / 4;
    graphic.append(
      svg("line", { x1: left, x2: right, y1: y(value), y2: y(value), stroke: "#dce6f1" }),
      svg(
        "text",
        { x: left - 8, y: y(value) + 4, "text-anchor": "end" },
        Math.abs(value) < 0.0001 && value !== 0
          ? value.toExponential(2)
          : Number(value.toPrecision(4)),
      ),
    );
    // Keep long decimal energies and large time coordinates clear of the frame.
    if (width < 450 && i % 2) continue;
    const tick = start + ((end - start) * i) / 4;
    const label = format(tick);
    graphic.append(
      svg(
        "text",
        { x: x(tick), y: 224, "text-anchor": "middle" },
        label.length <= 8 ? label : Number(tick.toPrecision(5)),
      ),
    );
  }
  graphic.append(
    svg("text", { x: (left + right) / 2, y: 247, "text-anchor": "middle" }, columns[0]),
  );
  if (min < 0)
    graphic.append(svg("line", { x1: left, x2: right, y1: y(0), y2: y(0), stroke: "#51657f" }));
  columns.slice(1).forEach((label, i) => {
    const color = ["#1263bc", "#a04e05", "#007367"][i];
    const key = element("span", label);
    key.style.color = color;
    key.style.setProperty("--style", ["solid", "dashed", "dotted"][i]);
    legend.append(key);
    graphic.append(
      svg("polyline", {
        points: points.map((row) => x(row[0]) + "," + y(row[i + 1])).join(" "),
        fill: "none",
        stroke: color,
        "stroke-width": 2.6,
        "stroke-dasharray": ["none", "8 4", "3 3"][i],
      }),
    );
  });
  if (columns[2] === "Observed" || columns[1] === "Residual") {
    const field = columns.length - 1;
    for (const row of rows)
      graphic.append(
        svg("circle", {
          cx: x(row[0]),
          cy: y(row[field]),
          r: 3,
          fill: field === 2 ? "#a04e05" : "#1263bc",
        }),
      );
  }
  if (chart.uncertainty) {
    const key = element("span", "Observed ± expanded uncertainty");
    key.style.color = "#654287";
    legend.append(key);
    chart.uncertainty.forEach((u, i) => {
      if (u === null) return;
      const [at, , value] = rows[i];
      const center = x(at),
        top = y(value + u),
        bottom = y(value - u);
      graphic.append(
        svg("path", {
          d: `M${center},${top} V${bottom} M${center - 3},${top} h6 M${center - 3},${bottom} h6`,
          stroke: "#654287",
          fill: "none",
          "stroke-width": 1.4,
        }),
      );
    });
  }
  const details = element("details");
  details.append(
    element("summary", "Sweep data · " + rows.length + " cases"),
    table({
      title,
      rows: chart.uncertainty ? rows.map((r, i) => [...r, chart.uncertainty[i]]) : rows,
      columns: [
        ...columns.map((c, i) => (i ? c + " (" + unit + ")" : c)),
        ...(chart.uncertainty ? ["Observed ± (" + unit + ")"] : []),
      ],
    }),
  );
  figure.append(caption, legend, graphic, details);
  return figure;
}

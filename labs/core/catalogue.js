const form = document.querySelector(".toolbar form");
const query = form.querySelector("input");
const discipline = form.querySelector("select");
const feedback = document.querySelector(".filter-status");
const entries = [...document.querySelectorAll("[data-discipline]")].map((node) => ({
  node,
  text: (node.dataset.search + " " + node.textContent).toLowerCase(),
}));

function filter() {
  const terms = query.value.trim().toLowerCase().split(/\s+/);
  let models = 0,
    assessments = 0;
  for (const { node, text } of entries) {
    node.hidden =
      Boolean(discipline.value && node.dataset.discipline !== discipline.value) ||
      !terms.every((term) => text.includes(term));
    if (!node.hidden) node.classList.contains("entry") ? models++ : assessments++;
  }
  document.querySelector(".pending").hidden = assessments === 0;
  feedback.hidden = !query.value && !discipline.value;
  feedback.querySelector("span").textContent =
    models + assessments
      ? `${models} experiment${models === 1 ? "" : "s"} · ${assessments} further assessment${assessments === 1 ? "" : "s"}`
      : "No matching experiments or assessments.";
}
form.hidden = false;
form.addEventListener("submit", (event) => event.preventDefault());
form.addEventListener("input", filter);
feedback.querySelector("button").addEventListener("click", () => {
  form.reset();
  filter();
  query.focus();
});
filter();

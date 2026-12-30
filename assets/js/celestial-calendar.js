const root = document.getElementById('calendar-root');
const modal = document.getElementById('explain-modal');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');
const modalClose = document.getElementById('modal-close');
const modalCancel = document.getElementById('modal-cancel');
const modalCopy = document.getElementById('modal-copy');

document.addEventListener('DOMContentLoaded', init);

async function init() {
  const year = document.getElementById('calendar-year');
  const timeZone = new Intl.DateTimeFormat(undefined, { timeZoneName: 'shortGeneric' })
    .formatToParts().find(part => part.type === 'timeZoneName')?.value || 'Local time';
  try {
    const res = await fetch('/data/events.json');
    if (!res.ok) throw new Error('Calendar feed returned ' + res.status);
    const now = Date.now();
    const events = (await res.json())
      .map(normalizeEvent)
      .filter(event => (event.end || event.start) >= now)
      .sort((a, b) => a.start - b.start);

    for (const value of new Set(events.map(event => event.start.getFullYear()))) {
      year.add(new Option(value, value));
    }

    function showYear() {
      const selected = events.filter(event => !year.value || event.start.getFullYear() === Number(year.value));
      const label = selected.length === 1 ? 'event' : 'events';
      document.getElementById('calendar-count').textContent = `${selected.length} ${label} · ${timeZone}`;
      renderEvents(selected);
    }
    document.getElementById('calendar-options').hidden = !events.length;
    year.addEventListener('change', showYear);
    showYear();
  } catch (err) {
    console.error('Failed to load events:', err);
    root.innerHTML = '<p>Could not load events.</p>';
  }

  wireModal();
}

function normalizeEvent(raw) {
  return {
    id: raw.id,
    title: raw.title,
    start: new Date(raw.start),
    end: raw.end ? new Date(raw.end) : null,
    location: raw.location || '',
    explanation: raw.explanation || '',
    link: raw.link || ''
  };
}

function renderEvents(events) {
  root.innerHTML = '';
  if (!events.length) {
    root.innerHTML = `<p>No upcoming events found.</p>`;
    return;
  }

  for (const ev of events) {
    const card = document.createElement('article');
    card.className = 'event-card';

    const title = document.createElement('h2');
    title.className = 'event-title';
    title.textContent = ev.title;

    const meta = document.createElement('div');
    meta.className = 'event-meta';
    meta.textContent = formatEventDate(ev.start, ev.end);

    const loc = document.createElement('div');
    loc.className = 'event-meta';
    loc.textContent = ev.location;

    const actions = document.createElement('div');
    actions.className = 'event-actions';

    const explainBtn = document.createElement('button');
    explainBtn.className = 'btn small';
    explainBtn.textContent = 'Explain';
    explainBtn.setAttribute('aria-label', 'Explain ' + ev.title);
    explainBtn.disabled = !ev.explanation;
    explainBtn.addEventListener('click', () => openExplanation(ev));

    if (ev.link) {
      const more = document.createElement('a');
      more.className = 'btn small secondary';
      more.href = ev.link;
      more.target = '_blank';
      more.rel = 'noopener noreferrer';
      more.textContent = ev.link.startsWith('https://eclipse.gsfc.nasa.gov/') ? 'NASA map' : 'Almanac';
      more.setAttribute('aria-label', `${more.textContent} for ${ev.title} (opens in a new tab)`);
      actions.appendChild(more);
    }

    actions.appendChild(explainBtn);
    card.appendChild(title);
    card.appendChild(meta);
    card.appendChild(loc);
    card.appendChild(actions);
    root.appendChild(card);
  }
}

function formatEventDate(start, end) {
  const optsDate = { year: 'numeric', month: 'short', day: 'numeric' };
  const optsTime = { hour: '2-digit', minute: '2-digit' };
  const startDate = start.toLocaleDateString(undefined, optsDate);
  const startTime = start.toLocaleTimeString(undefined, optsTime);
  if (!end) return `${startDate} • ${startTime}`;
  if (start.toDateString() === end.toDateString()) {
    const endTime = end.toLocaleTimeString(undefined, optsTime);
    return `${startDate} • ${startTime}–${endTime}`;
  }
  const endDate = end.toLocaleDateString(undefined, optsDate);
  const endTime = end.toLocaleTimeString(undefined, optsTime);
  return `${startDate} ${startTime} – ${endDate} ${endTime}`;
}

let opener;

function openExplanation(ev) {
  opener = document.activeElement;
  modalTitle.textContent = ev.title;
  modalBody.textContent = ev.explanation;
  modal.setAttribute('aria-hidden', 'false');
  modalClose.focus();
}

function closeModal() {
  if (modal.getAttribute('aria-hidden') === 'true') return;
  modal.setAttribute('aria-hidden', 'true');
  opener?.focus();
}

function wireModal() {
  modalClose.addEventListener('click', closeModal);
  modalCancel.addEventListener('click', closeModal);
  modalCopy.addEventListener('click', () => {
    const text = modalBody.innerText || modalBody.textContent;
    navigator.clipboard?.writeText(text).then(() => {
      modalCopy.textContent = 'Copied ✓';
      setTimeout(() => (modalCopy.textContent = 'Copy Explanation'), 1500);
    }).catch(() => {
      modalCopy.textContent = 'Copy failed';
      setTimeout(() => (modalCopy.textContent = 'Copy Explanation'), 1500);
    });
  });
  modal.addEventListener('click', (ev) => {
    if (ev.target === modal) closeModal();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeModal();
  });
}

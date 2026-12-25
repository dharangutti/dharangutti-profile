(function () {
  'use strict';

  var list = document.querySelector('[data-paper-source]');
  if (!list) return;

  var source = list.getAttribute('data-paper-source') || '/white-papers.html';
  var requestedLimit = Number.parseInt(list.getAttribute('data-paper-limit'), 10);
  var limit = Number.isFinite(requestedLimit) && requestedLimit > 0 ? requestedLimit : 4;

  function collapseWhitespace(value) {
    return (value || '').replace(/\s+/g, ' ').trim();
  }

  function safeUrl(value) {
    if (!value) return null;

    try {
      var url = new URL(value, document.baseURI);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      return url.href;
    } catch (error) {
      return null;
    }
  }

  function sourceText(element, selector) {
    var match = element.querySelector(selector);
    return match ? collapseWhitespace(match.textContent) : '';
  }

  function createExternalLink(sourceLink, title, contextLabel) {
    var href = safeUrl(sourceLink && sourceLink.getAttribute('href'));
    if (!href || !title) return null;

    var link = document.createElement('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = title;

    var context = document.createElement('span');
    context.className = 'sr-only';
    context.textContent = ' (' + contextLabel + ', opens in a new tab)';
    link.appendChild(context);
    return link;
  }

  function createDownloadLink(sourceLink, title) {
    var href = safeUrl(sourceLink && sourceLink.getAttribute('href'));
    if (!href) return null;

    var link = document.createElement('a');
    link.className = 'paper-action paper-download';
    link.href = href;
    link.textContent = 'Download PDF';
    link.setAttribute('type', sourceLink.getAttribute('type') || 'application/pdf');

    var downloadName = sourceLink.getAttribute('download');
    if (downloadName) link.setAttribute('download', downloadName);

    var context = document.createElement('span');
    context.className = 'sr-only';
    context.textContent = ' for ' + title;
    link.appendChild(context);

    var arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↓';
    link.appendChild(arrow);
    return link;
  }

  function createRecordActions(sourcePaper, title) {
    var record = sourcePaper.querySelector('.paper-actions .view-record');
    var action = createExternalLink(record, sourceText(sourcePaper, '.view-record'), title);
    if (!action) return null;

    var actions = document.createElement('div');
    actions.className = 'record-actions';
    action.className = 'paper-action view-record';
    action.insertAdjacentHTML('beforeend', '<svg class="icon" aria-hidden="true"><use href="#external"/></svg>');
    actions.appendChild(action);

    var contact = sourcePaper.querySelector('.access-notice a');
    var href = safeUrl(contact && contact.getAttribute('href'));
    if (href) {
      var enquiry = document.createElement('a');
      enquiry.href = href;
      enquiry.textContent = 'Access enquiries';
      actions.appendChild(enquiry);
    }
    return actions;
  }

  function createPaperCard(sourcePaper) {
    var titleSource = sourcePaper.querySelector('.paper-title');
    var title = sourceText(sourcePaper, '.paper-title');
    var description = sourceText(sourcePaper, '.paper-description');
    var meta = sourceText(sourcePaper, '.paper-meta');
    var titleLink = createExternalLink(titleSource, title, 'DOI record');

    if (!titleLink || !meta) return null;

    var card = document.createElement('article');
    card.className = 'paper';

    var copy = document.createElement('div');
    copy.className = 'paper-copy';

    var metaElement = document.createElement('p');
    metaElement.className = 'paper-meta';
    metaElement.textContent = meta;
    copy.appendChild(metaElement);

    var heading = document.createElement('h3');
    heading.appendChild(titleLink);
    copy.appendChild(heading);

    if (description) {
      var details = document.createElement('details');
      var summary = document.createElement('summary');
      summary.textContent = 'Abstract';
      var context = document.createElement('span');
      context.className = 'sr-only';
      context.textContent = ' for ' + title;
      summary.appendChild(context);
      var abstract = document.createElement('p');
      abstract.textContent = description;
      details.append(summary, abstract);
      copy.appendChild(details);
    }

    card.appendChild(copy);
    var action = sourcePaper.dataset.access === 'restricted'
      ? createRecordActions(sourcePaper, title)
      : createDownloadLink(sourcePaper.querySelector('.paper-actions .paper-download'), title);
    if (action) card.appendChild(action);
    return card;
  }

  // Use the complete library already fetched for the four featured papers.
  function showResearchCounts(archive) {
    var counts = document.querySelector('.research-counts');
    var papers = archive.querySelectorAll('.library .paper-item');
    if (!counts || !papers.length) return;

    var topics = new Set();
    var archived = 0;
    for (var paper of papers) {
      var topic = sourceText(paper, '.topic');
      if (topic) topics.add(topic);
      if (paper.querySelector('[data-zenodo-record]')) archived++;
    }
    document.getElementById('total-papers').textContent = papers.length;
    document.getElementById('total-archived').textContent = archived;
    document.getElementById('total-topics').textContent = topics.size;
    counts.hidden = false;
  }

  function showMessage(message) {
    var status = document.createElement('p');
    status.className = 'paper-load-status';
    status.textContent = message;
    list.replaceChildren(status);
    return status;
  }

  // Without JavaScript the permanent archive link is still available.
  list.hidden = false;
  list.setAttribute('aria-busy', 'true');
  showMessage('Loading latest white papers…');

  fetch(source, {
    headers: { Accept: 'text/html' },
    cache: 'no-cache'
  })
    .then(function (response) {
      if (!response.ok) throw new Error('White papers request failed');
      return response.text();
    })
    .then(function (html) {
      var documentFragment = new DOMParser().parseFromString(html, 'text/html');
      var sourceList = documentFragment.querySelector('#paper-list-zenodo');
      if (!sourceList) throw new Error('White papers list not found');

      var cards = Array.from(sourceList.querySelectorAll(':scope > .paper-item'))
        .map(createPaperCard)
        .filter(Boolean)
        .slice(0, limit);
      if (!cards.length) throw new Error('No archived papers found');

      list.replaceChildren.apply(list, cards);
      showResearchCounts(documentFragment);
    })
    .catch(function () {
      var status = showMessage('The paper list could not be loaded. ');
      var link = document.createElement('a');
      link.href = '/white-papers.html';
      link.textContent = 'Browse all white papers';
      status.appendChild(link);
    })
    .finally(function () {
      list.setAttribute('aria-busy', 'false');
    });
})();

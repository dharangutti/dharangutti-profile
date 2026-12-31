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

  function createDownloadLink(url, title, downloadName, type, label) {
    var href = safeUrl(url);
    if (!href) return null;

    var link = document.createElement('a');
    link.className = 'paper-action paper-download';
    link.href = href;
    link.textContent = label || 'Download PDF';
    link.setAttribute('type', type || 'application/pdf');
    if (downloadName) link.setAttribute('download', downloadName);

    var context = document.createElement('span');
    context.className = 'sr-only';
    context.textContent = (label ? ' · Download PDF for ' : ' for ') + title;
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
    var descriptions = sourcePaper.querySelectorAll('.paper-description');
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

    if (descriptions.length) {
      var details = document.createElement('details');
      var summary = document.createElement('summary');
      summary.textContent = descriptions.length > 1 ? 'Abstracts' : 'Abstract';
      var context = document.createElement('span');
      context.className = 'sr-only';
      context.textContent = ' for ' + title;
      summary.appendChild(context);
      details.appendChild(summary);
      for (var description of descriptions) {
        if (descriptions.length > 1 && description.previousElementSibling?.matches('h3')) {
          var subheading = document.createElement('h4');
          subheading.textContent = description.previousElementSibling.textContent;
          details.appendChild(subheading);
        }
        var abstract = document.createElement('p');
        abstract.textContent = collapseWhitespace(description.textContent);
        details.appendChild(abstract);
      }
      copy.appendChild(details);
    }

    var lab = sourcePaper.querySelector('.open-lab');
    var labUrl = safeUrl(lab && lab.getAttribute('href'));
    if (labUrl && new URL(labUrl).origin === location.origin) {
      var explore = document.createElement('a');
      explore.className = 'paper-action open-lab';
      explore.href = labUrl;
      explore.textContent = collapseWhitespace(lab.textContent);
      explore.setAttribute('aria-label', lab.getAttribute('aria-label'));
      copy.appendChild(explore);
    }
    card.appendChild(copy);
    if (sourcePaper.hasAttribute('data-zenodo-access')) {
      var actions = createRecordActions(sourcePaper, title);
      if (actions) {
        card.appendChild(actions);
      }
    } else {
      var pdfs = sourcePaper.querySelectorAll('.paper-download');
      var links = document.createElement('div');
      links.className = 'document-downloads';
      for (var pdf of pdfs) {
        var link = createDownloadLink(pdf.getAttribute('href'), title, pdf.download, pdf.type, pdf.dataset.documentLabel);
        if (!link) continue;
        if (pdf.hasAttribute('data-zenodo-download')) link.dataset.zenodoDownload = pdf.dataset.zenodoDownload;
        (pdfs.length > 1 ? links : card).appendChild(link);
      }
      if (links.childElementCount) card.appendChild(links);
    }
    var check = ZenodoAccess.availability(sourcePaper, card, function (file) {
      metaElement.textContent = meta + file.label;
      if (file.state === 'open') {
        card.querySelector('.record-actions').replaceWith(createDownloadLink(file.download, title, file.name));
      }
    }, refresh);
    function refresh() {
      // Record or local links are already usable if the check fails.
      check().catch(function () {});
    }
    if (check) refresh();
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

      var cards = [];
      for (var paper of sourceList.querySelectorAll(':scope > .paper-item')) {
        var card = createPaperCard(paper);
        if (!card) continue;
        cards.push(card);
        if (cards.length === limit) break;
      }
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

(() => {
  const navigation = document.querySelector('.main-nav');
  const main = document.getElementById('main');
  const initialContent = main.querySelector('.page-section');
  const pages = new Map(Array.from(navigation.querySelectorAll('[data-section-link]'), link => {
    const name = link.dataset.sectionLink;
    return [name, { name, link }];
  }));

  const initialPage = pages.get(initialContent.dataset.section);
  initialPage.content = initialContent;
  initialPage.title = document.title;
  initialPage.mathTypeset = true;

  const researchPage = pages.get('research');
  const homeUrl = new URL(researchPage.link.href);
  const directoryPath = new URL('.', homeUrl).pathname;
  const isHosted = ['http:', 'https:'].includes(window.location.protocol);

  // Support the original index.html#teaching (etc.) URLs as well as the
  // individual HTML pages. Unrecognized fragments on Research are paper links.
  function pageForLocation() {
    const currentUrl = new URL(window.location.href);
    const isHome = currentUrl.pathname === homeUrl.pathname || currentUrl.pathname === directoryPath;
    const fragment = currentUrl.hash.slice(1);

    if (isHome && pages.has(fragment)) {
      return pages.get(fragment);
    }

    return Array.from(pages.values()).find(page => page.link.pathname === currentUrl.pathname)
      || researchPage;
  }

  if (!isHosted) {
    // Local files use ordinary links, since browsers restrict cross-file fetches.
    // Old index.html section bookmarks are redirected to the corresponding file.
    const requestedPage = pageForLocation();
    if (requestedPage !== initialPage) {
      window.location.replace(requestedPage.link.href);
    }
    return;
  }

  const loading = document.createElement('p');
  loading.hidden = true;
  loading.setAttribute('role', 'status');
  main.append(loading);

  let activePage = initialPage;
  let navigationRequest = 0;
  let mathQueue = Promise.resolve();

  // Each standalone HTML file is the only source for its section. Cache loaded
  // sections in the current document so revisiting them is immediate.
  function loadPage(page) {
    if (!page.request) {
      page.request = fetch(page.link.href)
        .then(response => {
          if (!response.ok) {
            throw new Error(`Could not load ${page.name}.`);
          }
          return response.text();
        })
        .then(html => {
          const source = new DOMParser().parseFromString(html, 'text/html');
          const content = source.querySelector('.page-section');
          if (!content || content.dataset.section !== page.name) {
            throw new Error(`Missing content for ${page.name}.`);
          }

          page.content = document.importNode(content, true);
          page.content.hidden = true;
          page.title = source.title;
          main.append(page.content);
        })
        .finally(() => {
          page.request = null;
        });
    }

    return page.request;
  }

  function typesetPage(page) {
    const mathJax = window.MathJax;
    if (page.mathTypeset || !mathJax || typeof mathJax.typesetPromise !== 'function') {
      return;
    }

    page.mathTypeset = true;
    mathQueue = mathQueue
      .then(() => mathJax.startup.promise)
      .then(() => mathJax.typesetPromise([page.content]))
      .catch(error => {
        page.mathTypeset = false;
        console.warn('MathJax:', error);
      });
  }

  async function showPage(page) {
    const request = ++navigationRequest;
    const previousPage = activePage;
    activePage = page;

    pages.forEach(candidate => {
      if (candidate.content) {
        candidate.content.hidden = candidate !== page;
      }
      if (candidate === page) {
        candidate.link.setAttribute('aria-current', 'page');
      } else {
        candidate.link.removeAttribute('aria-current');
      }
    });

    loading.hidden = Boolean(page.content);

    if (!page.content) {
      loading.textContent = `Loading ${page.link.textContent}…`;
      try {
        await loadPage(page);
      } catch (error) {
        if (request === navigationRequest) {
          window.location.replace(page.link.href);
        }
        return;
      }

      // A visitor may have selected another section while the request was pending.
      if (request !== navigationRequest) {
        return;
      }
      page.content.hidden = false;
      loading.hidden = true;
    }

    document.title = page.title;
    typesetPage(page);

    // Restore a paper reference when navigating back from another section.
    if (previousPage !== page && page === researchPage) {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target && page.content.contains(target)) {
        target.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    }
  }

  pages.forEach(page => {
    page.link.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      event.preventDefault();
      const destination = new URL(homeUrl);
      destination.hash = page.name;
      if (window.location.href !== destination.href) {
        window.history.pushState(null, '', destination.href);
      }
      showPage(page);
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });

  const showLocation = () => showPage(pageForLocation());
  window.addEventListener('popstate', showLocation);
  window.addEventListener('hashchange', showLocation);
  showLocation();
})();

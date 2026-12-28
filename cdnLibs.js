/* =========================================================
   cdnLibs.js — the third-party libraries, loaded on first use
   (window.CdnLibs). Unit-tested in tests/cdnLibs.test.mjs.

   All six used to load on every start (~900 KB compressed, and pdf.js held up
   the first paint) although most sessions need none of them. Now:
     CdnLibs.load('jspdf')  → Promise of the library's global
     CdnLibs.preload([...]) → the same, failures ignored (the Share sheet does
                              this so an export still runs on its own tap)
     CdnLibs.warm()         → once the page is idle, puts the files in the
                              offline cache without running them, so a feature
                              works on stage even if it was never opened online

   Every file is one exact npm version on jsDelivr with its SHA-384. A changed
   file is refused by the browser. After changing a version run
   scripts/check-cdn-hashes.mjs: it prints the hash to put here.
========================================================= */
(function (root) {
  'use strict';

  var NPM = 'https://cdn.jsdelivr.net/npm/';
  var TIMEOUT_MS = 30000;

  var LIBS = {
    pdfjs: {
      path: 'pdfjs-dist@2.16.105/build/pdf.min.js',
      integrity: 'sha384-uLiAv4VcjM5H2Jsqzl8EajEaxPugj1CIzQaCjQ8c5//vC+elhxO5pZfXGxoLQi1W',
      global: 'pdfjsLib',
      what: 'the PDF reader',
      worker: {
        path: 'pdfjs-dist@2.16.105/build/pdf.worker.min.js',
        integrity: 'sha384-cdzss87ZwpiG252tPQexupMwS1W1lTzzgy/UlNUHXW6h8aaJpBizRQk9j8Vj3zw9',
      },
    },
    html2canvas: {
      path: 'html2canvas@1.4.1/dist/html2canvas.min.js',
      integrity: 'sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H',
      global: 'html2canvas',
      what: 'the image tools',
    },
    jspdf: {
      path: 'jspdf@2.5.1/dist/jspdf.umd.min.js',
      integrity: 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk',
      global: 'jspdf',
      what: 'the PDF tools',
    },
    abcjs: {
      path: 'abcjs@6.2.2/dist/abcjs-basic-min.js',
      integrity: 'sha384-5nqtJ2Sc/D/Haeh8FXSBRRMme+jBO3p3Bk3yYsRQLrYEO7XIJwx/mDt+BEVN9Hda',
      global: 'ABCJS',
      what: 'the ABC notation tools',
    },
    jszip: {
      path: 'jszip@3.10.1/dist/jszip.min.js',
      integrity: 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG',
      global: 'JSZip',
      what: 'the .mxl reader',
    },
    vexflow: {
      path: 'vexflow@3.0.9/releases/vexflow-min.js',
      integrity: 'sha384-WRniR2ll3hn3ssfNXsLFtaohSe9yNliVmcnn6UUz9w+T7xJUHRyhzZ9VeFj9B2Me',
      global: 'Vex',
      what: 'the notation drawing tools',
    },
  };

  var pending = {};

  function lib(name) {
    if (!Object.prototype.hasOwnProperty.call(LIBS, name))
      throw new Error('Unknown library: ' + name);
    return LIBS[name];
  }

  /** The library's global if it is on the page already, else null. */
  function ready(name) {
    return root[lib(name).global] || null;
  }

  function loadError(what) {
    return new Error("Couldn't load " + what + '. Check your connection and try again.');
  }

  function injectScript(file) {
    return new Promise(function (resolve, reject) {
      var s = root.document.createElement('script');
      var timer = root.setTimeout(function () {
        fail();
      }, TIMEOUT_MS);
      function fail() {
        root.clearTimeout(timer);
        s.remove();
        reject(new Error('script failed: ' + file.path));
      }
      s.src = NPM + file.path;
      s.integrity = file.integrity;
      s.crossOrigin = 'anonymous';
      s.referrerPolicy = 'no-referrer';
      s.onload = function () {
        root.clearTimeout(timer);
        resolve();
      };
      s.onerror = fail;
      root.document.head.appendChild(s);
    });
  }

  /**
   * Throw away a copy the offline worker may hold: a CDN error page kept there
   * would be refused by the integrity check on every try from then on.
   */
  function dropCached(file) {
    if (!root.caches) return Promise.resolve();
    return root.caches
      .keys()
      .then(function (names) {
        return Promise.all(
          names
            .filter(function (n) {
              return n.indexOf('csmp-') === 0;
            })
            .map(function (n) {
              return root.caches.open(n).then(function (c) {
                return c.delete(NPM + file.path);
              });
            })
        );
      })
      .catch(function () {});
  }

  /** Run `get`; if it fails, drop the cached copy and run it once more. */
  function withFreshRetry(file, get) {
    return get().catch(function () {
      return dropCached(file).then(get);
    });
  }

  /**
   * pdf.js runs its parser in a worker made from a URL, which no browser checks.
   * Fetch it with its hash and hand pdf.js a blob of exactly those bytes.
   */
  function setUpPdfWorker(file) {
    var options = root.pdfjsLib.GlobalWorkerOptions;
    if (options.workerSrc) return Promise.resolve();
    return withFreshRetry(file, function () {
      return fetchFile(file).then(function (res) {
        return res.blob();
      });
    }).then(function (blob) {
      options.workerSrc = root.URL.createObjectURL(
        new root.Blob([blob], { type: 'text/javascript' })
      );
    });
  }

  function fetchFile(file, extra) {
    var init = {
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      integrity: file.integrity,
    };
    for (var k in extra || {}) init[k] = extra[k];
    return root.fetch(NPM + file.path, init).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + file.path);
      return res;
    });
  }

  /**
   * Promise of the library's global. Loads it once; a failure is a sentence for the user and
   * is not kept, so the next try really tries again.
   */
  function load(name) {
    var l = lib(name);
    if (pending[name]) return pending[name];
    var script = ready(name)
      ? Promise.resolve()
      : withFreshRetry(l, function () {
          return injectScript(l);
        });
    pending[name] = script
      .then(function () {
        if (!ready(name)) throw new Error(l.global + ' is missing after ' + l.path);
        return l.worker ? setUpPdfWorker(l.worker) : null;
      })
      .then(function () {
        return ready(name);
      })
      .catch(function (e) {
        delete pending[name];
        if (root.console) root.console.warn('CdnLibs:', e);
        throw loadError(l.what);
      });
    return pending[name];
  }

  /** Start loading these now; whoever needs one still calls load() and gets its error there. */
  function preload(names) {
    (names || []).forEach(function (n) {
      load(n).catch(function () {});
    });
  }

  function allFiles() {
    var files = [];
    for (var name in LIBS) {
      files.push(LIBS[name]);
      if (LIBS[name].worker) files.push(LIBS[name].worker);
    }
    return files;
  }

  /**
   * Put every library in the offline cache without running it: one at a time, at low priority,
   * only where the offline worker is in charge, and never on a metered ("save data") connection.
   * A file that fails is skipped, the rest still go in. Resolves with the number of files
   * fetched; never rejects.
   */
  function warm() {
    var nav = root.navigator || {};
    if (!nav.serviceWorker || !root.caches || nav.onLine === false) return Promise.resolve(0);
    if (nav.connection && nav.connection.saveData) return Promise.resolve(0);
    return Promise.resolve(nav.serviceWorker.ready)
      .then(function () {
        if (!nav.serviceWorker.controller) return 0;
        return allFiles().reduce(function (chain, file) {
          return chain.then(function (n) {
            return root.caches
              .match(NPM + file.path)
              .then(function (hit) {
                if (hit) return n;
                return fetchFile(file, { priority: 'low' })
                  .then(function (res) {
                    return res.blob();
                  })
                  .then(function () {
                    return n + 1;
                  });
              })
              .catch(function () {
                return n;
              });
          });
        }, Promise.resolve(0));
      })
      .catch(function () {
        return 0;
      });
  }

  var api = { LIBS: LIBS, NPM: NPM, ready: ready, load: load, preload: preload, warm: warm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CdnLibs = api;
})(typeof window !== 'undefined' ? window : globalThis);

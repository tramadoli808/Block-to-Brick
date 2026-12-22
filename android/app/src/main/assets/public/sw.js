/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "2ec86e84939a8b674acfff2571bd4095"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a06d399c899b5bfcebdca80a5c95c2f6"
  }, {
    "url": "pwa-192x192.png",
    "revision": "2f2ccb1655f59161055a91cd4506fffc"
  }, {
    "url": "index.html",
    "revision": "1a49e69e4b665b2672bb80b635a6050f"
  }, {
    "url": "icon.svg",
    "revision": "2e5593ee6c028ddd906eab017d772b35"
  }, {
    "url": "favicon.ico",
    "revision": "626be09a1086db297de8cd4b202241a7"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "b6031392e503edf800dfdb48f8057aff"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/index-DxkAIF26.css",
    "revision": null
  }, {
    "url": "assets/index-7YmE-4VQ.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "b6031392e503edf800dfdb48f8057aff"
  }, {
    "url": "favicon.ico",
    "revision": "626be09a1086db297de8cd4b202241a7"
  }, {
    "url": "icon.svg",
    "revision": "2e5593ee6c028ddd906eab017d772b35"
  }, {
    "url": "pwa-192x192.png",
    "revision": "2f2ccb1655f59161055a91cd4506fffc"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a06d399c899b5bfcebdca80a5c95c2f6"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "2ec86e84939a8b674acfff2571bd4095"
  }, {
    "url": "manifest.webmanifest",
    "revision": "5228170280b91ac6450ab0a41fca666e"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));

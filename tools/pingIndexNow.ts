/**
 * IndexNow Instant Search Engine Indexing Script
 * Pings api.indexnow.org to notify Microsoft Bing, Yandex, Seznam, and Naver
 * of updated URLs on https://apex.arwam.com.
 *
 * Usage: npm run indexnow
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const INDEXNOW_KEY = 'c4a918e26b0d4f739a51e8d03c627b94';
export const HOST = 'apex.arwam.com';

export const URLS = [
  `https://${HOST}/`,
  `https://${HOST}/llms.txt`,
  `https://${HOST}/llms-full.txt`,
];

async function pingIndexNow() {
  const payload = {
    host: HOST,
    key: INDEXNOW_KEY,
    keyLocation: `https://${HOST}/${INDEXNOW_KEY}.txt`,
    urlList: URLS,
  };

  console.log(`[IndexNow] Submitting ${URLS.length} URLs to https://api.indexnow.org/indexnow ...`);

  try {
    const response = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (response.status === 200 || response.status === 202) {
      console.log(`[IndexNow] Success (${response.status})! Search engines have been notified.`);
    } else {
      const text = await response.text();
      console.log(`[IndexNow] Response (${response.status}):`, text || 'Accepted');
    }
  } catch (err) {
    console.error('[IndexNow] Error pinging search engines:', err instanceof Error ? err.message : String(err));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  void pingIndexNow();
}

# News Sift TH

[ภาษาไทย](README.th.md) · [Offline example](examples/demo.json) · [MIT](LICENSE)

Search for Thai or English news and keep the evidence behind each headline.
News Sift TH is a small server-side Node.js module and command-line tool.
It sends one query to [Exa Search](https://exa.ai/docs/reference/search),
removes tracking links, groups matching headlines, and keeps every distinct
source URL in the group. A reporter can open the sources before writing.

## Try it in a minute

Use Node.js 22 or newer. The demo uses fictional reports, makes no network
requests and needs no API key. There are no runtime packages to install.

```sh
git clone https://github.com/okpakorn-source/news-sift-th.git
cd news-sift-th
npm run demo
npm test
```

The demo starts with six rows. Two URLs point to the same story, a second
outlet uses Thai digits in its headline, and one article falls outside the
24-hour window. Three headline groups remain. The first one has two links.

| Example headline | Source | Other matching sources |
| --- | --- | --- |
| เมืองตัวอย่างเปิดเส้นทางจักรยาน 3 สาย | daily.example.org | wire.example.org |
| Community group shares a map of new cycle lanes | local.example.org | |
| แผนที่จุดจอดจักรยานรอบสถานี | daily.example.org | |

## Run a live query

Get an [Exa key](https://dashboard.exa.ai/) and set `EXA_API_KEY` in your
server environment. You can also put it in a local, ignored `.env` file
and run `node --env-file=.env bin/news-sift.js "รถไฟฟ้า"`.
Each command below makes **one** API request and can incur a charge.
No automatic retries or follow-up article downloads are performed.

```sh
node bin/news-sift.js "การเดินรถไฟฟ้าในกรุงเทพฯ" --hours 12 --markdown
node bin/news-sift.js "regional flood warnings" --language en --hours 48 --limit 5
node bin/news-sift.js "พยากรณ์อากาศ" --domain tmd.go.th --domain thaipbs.or.th
```

Output is JSON by default. Use `--markdown` for a readable brief with Bangkok
timestamps. Errors go to stderr with a nonzero exit status.

## Use it from a server

Install from GitHub in a separate Node.js project. Pin a tag or commit for reproducibility.

```sh
npm install github:okpakorn-source/news-sift-th#v0.1.0
```

```js
import { searchNews, toMarkdown } from '@okpakorn-source/news-sift-th';

const digest = await searchNews('ขนส่งสาธารณะ', {
  language: 'th', hours: 12, limit: 8, timeoutMs: 4000
});
for (const story of digest.stories) {
  console.log(story.title, [story.url, ...story.alsoReportedBy.map(r => r.url)]);
}
console.log(toMarkdown(digest));
```

In Next.js call this from server code only. Keep keys outside browser bundles.
Authenticate and rate-limit any public route you build around it.

| JS option | CLI | Default | Meaning |
| --- | --- | --- | --- |
| `language` | `--language` | `th` | Thai or English query hint (`th` or `en`). Mixed languages can appear. |
| `hours` | `--hours` | 24 | Rolling publication window, 1–744 hours |
| `limit` | `--limit` | 10 | Requested results, 1–10, before filtering and grouping |
| `domains` | `--domain` | all | Up to 20 hostnames, including subdomains. Repeat the flag to add one. |
| `timeoutMs` | `--timeout` | 4000 | Request deadline in milliseconds, 1–60000 |
| `signal` | — | — | Optional AbortSignal |
| `apiKey` | — | `EXA_API_KEY` | Server-side credential |
| `fetchImpl` | — | `fetch` | Trusted HTTP client for tests. Receives the key. |

### Output and ordering

- `since` and `until` are UTC timestamps. `received` counts the original rows.
  `stories` can be empty, including when Exa returns only undated reports.
- A story contains a digest-local `id`, `title`, `url`, `source` hostname,
  `published` UTC time, a short `excerpt` from the first highlight when available,
  and `alsoReportedBy` with the other matching reports.
- The newest report for a cleaned URL wins. Matching headlines are grouped with
  Thai word segmentation and digit normalization. For example, ๓ and 3 match,
  while 3 and 4 stay separate. The newest version leads each group.
- The first pass shows one lead per hostname, newest first. Additional leads
  from the same host appear in later passes. Two hostnames may share an owner
  or a news wire. A matching headline is only a clue for human review.
- The `lite` search mode queries Exa's index. There can be a delay before new
  articles appear. A timeout stops the local wait and may still incur usage.
  `NewsSearchError.status` holds the HTTP status when available.

### Reprocess results offline

```js
import { siftNews } from '@okpakorn-source/news-sift-th';

const digest = siftNews([
  { title: 'ทดสอบ', url: 'https://example.org/1', publishedDate: '2026-06-09T01:00:00Z' }
], { now: new Date('2026-06-09T03:00:00Z'), hours: 6 });
console.log(digest.stories.length); // 1
```

### Working with sources

The query, time range and optional domain list are sent to Exa. Keep confidential
material out of queries. Treat returned titles, highlights and links as untrusted
data. Verify dates and claims at the original publisher. Check reuse rights before
republishing. The [MIT license](LICENSE) covers this code. Publishers retain their
rights in their content.

## Contribute

Run `npm test` and `npm run demo` before submitting changes. Bug reports are
particularly useful for Thai segmentation, date handling and false matches.
Please include a small fictional fixture and the expected grouping. Omit API keys,
private sources and real subscriber data.

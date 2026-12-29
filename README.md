# News Sift TH

[ภาษาไทย](README.th.md) · [Offline example](examples/demo.json) · [MIT](LICENSE)

Search for Thai or English news and keep the evidence behind each headline.
News Sift TH is a small server-side Node.js module and command-line tool.
Use [Exa Search](https://exa.ai/docs/reference/search) alone or compare
its coverage against RSS, Serper News and Tavily in a single search.
Each group keeps distinct publisher links and shows which services found them.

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

## Try real news without a key

Version 0.2 adapts the maintainer's newsroom RSS reader, Serper and Tavily
field mappings, and parallel source collector for a standalone library.
The collection step can run without a database or a web app.

```sh
node bin/news-sift.js "ไทย" --source rss --markdown
node bin/news-sift.js "president" --language en --source rss
npm run check:feeds
```

RSS mode searches the latest public feeds from Khaosod, Matichon and
Workpoint Today for Thai, or BBC World for English. The keyword stays local.
It matches a literal phrase in titles and descriptions. A feed only exposes
recent items, so a longer window cannot recover entries that have rolled off.
The built-in client caches each feed for 15 minutes in the current process.
The manual check reports counts, elapsed time and feed failures. An empty
result can be valid. The offline test suite never contacts these sites.

## Compare providers

```sh
node bin/news-sift.js "รถไฟ" --source rss --source exa --hours 12
```

```js
import { collectNews } from '@okpakorn-source/news-sift-th';

const digest = await collectNews('รถไฟ', {
  sources: ['rss', 'exa', 'serper', 'tavily'], hours: 24, timeoutMs: 4000
});
console.table(digest.sources);
for (const story of digest.stories) console.log(story.source, story.via, story.url);
```

| Source | Server environment variable | Requests per search |
| --- | --- | --- |
| rss | none | Up to three public feeds |
| exa | `EXA_API_KEY` | One Exa lite query |
| serper | `SERPER_API_KEY` | One Google News query via Serper |
| tavily | `TAVILY_API_KEY` | One Tavily basic news search |

Only enable services you intend to pay for. The CLI defaults to Exa for
compatibility. `collectNews()` defaults to RSS. Repeating a provider never
bills a second call. A missing key stops the entire plan before dispatch.
You can also provide `keys` with server-side values indexed by service.
The selected services run concurrently under one deadline. Each receives
its own credential and uses a fixed HTTPS endpoint with redirects disabled.

The `sources` array gives the status of each service. Reports from successful
services survive another service's outage. Check for `partial` (feed outage)
or `failed` before interpreting missing coverage. Total failure throws.
`via` lists services that returned the same cleaned URL. `source` identifies
the publisher hostname. Relative Serper dates are approximate. The library
filters all publication dates and domains locally before grouping.

## Run a live Exa query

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
npm install github:okpakorn-source/news-sift-th#v0.2.0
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
- Exa's `lite` search mode queries its index. There can be a delay before new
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

Selected search APIs receive the query and supported filters. Keep confidential
material out of queries. Treat returned titles, highlights and links as untrusted
data. Verify dates and claims at the original publisher. Check reuse rights before
republishing. The [MIT license](LICENSE) covers this code. Publishers retain their
rights in their content.

## Contribute

Run `npm test` and `npm run demo` before submitting changes. Bug reports are
particularly useful for Thai segmentation, date handling and false matches.
Please include a small fictional fixture and the expected grouping. Omit API keys,
private sources and real subscriber data.

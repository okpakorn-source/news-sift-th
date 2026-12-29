// Manual, networked check. No API keys, full articles, or excerpts in the output.
import { collectNews } from '../src/index.js';

for (const [language, topic] of [['th', 'ไทย'], ['en', 'president']]) {
  try {
    const start = performance.now();
    const digest = await collectNews(topic, { language, sources: ['rss'], hours: 24 });
    const reports = digest.stories.flatMap(s => [s, ...s.alsoReportedBy]);
    console.log(JSON.stringify({
      language, topic, until: digest.until, elapsedMs: Math.round(performance.now() - start),
      matched: digest.received, groupsShown: digest.stories.length,
      publishersShown: new Set(reports.map(r => r.source)).size,
      failedFeeds: digest.sources[0].failedFeeds
    }));
    if (digest.sources[0].status !== 'ok') process.exitCode = 1;
  } catch {
    console.error('Could not retrieve ' + language + ' feeds');
    process.exitCode = 1;
  }
}

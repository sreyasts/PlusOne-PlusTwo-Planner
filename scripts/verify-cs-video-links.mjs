import catalog from '../src/data/cs-study-catalog.json' with { type: 'json' };

const videos = new Map(catalog.entries.flatMap(entry => entry.videos).map(video => [video.id, video]));
for (const marathon of catalog.marathons) videos.set(marathon.video.id, marathon.video);

const rows = [];
const sources = [...videos.values()];
for (let start = 0; start < sources.length; start += 4) {
  const batch = sources.slice(start, start + 4);
  const checked = await Promise.all(batch.map(async video => {
    const watchUrl = `https://www.youtube.com/watch?v=${video.id}`;
    const metadata = new URL('https://www.youtube.com/oembed');
    metadata.search = new URLSearchParams({ url: watchUrl, format: 'json' });
    try {
      const response = await fetch(metadata, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) return { watchUrl, channel: video.channel, issue: `HTTP ${response.status}` };
      const data = await response.json();
      return { watchUrl, channel: video.channel, issue: data.type === 'video' && data.title ? null : 'Missing video metadata' };
    } catch (error) {
      return { watchUrl, channel: video.channel, issue: error.message };
    }
  }));
  rows.push(...checked);
}

const issues = rows.filter(row => row.issue);
console.log(`YouTube reported video metadata for ${rows.length - issues.length}/${rows.length} catalog sources.`);
for (const { watchUrl, channel, issue } of issues) console.error(`${watchUrl} · ${channel} · ${issue}`);
if (issues.length) process.exitCode = 1;

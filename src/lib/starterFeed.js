export const STARTER_FEED_URL = 'https://pod-wave.app/starter/feed.xml';

export const STARTER_FEED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
  xmlns:creativeCommons="http://backend.userland.com/creativeCommonsRssModule"
  xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>POD-WAVE Starter (Sample — CC0, delete anytime)</title>
    <link>https://pod-wave.app</link>
    <description>Bundled CC0 starter feed pre-cached for instant offline playback and Silence Trim testing.</description>
    <language>en-us</language>
    <itunes:author>POD-WAVE Studio</itunes:author>
    <itunes:category text="Technology"/>
    <creativeCommons:license>https://creativecommons.org/publicdomain/zero/1.0/</creativeCommons:license>
    <item>
      <guid>podwave-starter-ep-01</guid>
      <title>Welcome to POD-WAVE (CC0 Sample)</title>
      <pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate>
      <enclosure url="/starter/starter.wav" type="audio/wav" length="192044"/>
      <itunes:duration>00:12</itunes:duration>
      <itunes:episode>1</itunes:episode>
      <itunes:explicit>no</itunes:explicit>
      <description>A 12-second CC0 audio sample with two deliberate silence gaps so you can hear Silence Trim and Smart-Speed in action immediately.</description>
    </item>
  </channel>
</rss>`;

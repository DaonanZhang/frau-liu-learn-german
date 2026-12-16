const BILIBILI_VIDEOS = {
  "TELC B2": "https://player.bilibili.com/player.html?isOutside=true&aid=117629993878793&bvid=BV1amsg67E5w&cid=43673912995&p=1",
  "TELC C1": "https://player.bilibili.com/player.html?isOutside=true&aid=117629893216816&bvid=BV18Dsg6LEeR&cid=43673388356&p=1",
};

export default function GuideVideoPlayer({ guide }) {
  const badges = Array.isArray(guide?.badges) ? guide.badges : [];
  const scopes = Array.isArray(guide?.exam_scopes) ? guide.exam_scopes : [];
  const examScope = Object.keys(BILIBILI_VIDEOS).find((scope) => scopes.includes(scope));
  const isSpeakingGuide = badges.includes("Sprechen") || /\bSprechen\b/i.test(guide?.title || "");

  if (!examScope || !isSpeakingGuide) return null;

  return (
    <section className="exam-guide-video" aria-label="口语视频讲解">
      <iframe
        src={BILIBILI_VIDEOS[examScope]}
        title={`${guide.title} 视频`}
        loading="lazy"
        scrolling="no"
        frameBorder="0"
        allowFullScreen
      />
    </section>
  );
}

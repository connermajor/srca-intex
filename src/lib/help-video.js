// =====================================================================================================
// src/lib/help-video.js: the staff how-to video shown on the admin Help page (/admin/help), and its transcript.
//
// The video is made outside this repository (a Remotion project, "howto-admin-video", with screen recordings of the local site and an
// ElevenLabs narration). Its build writes three files that are copied here:
//   public/video/admin-howto.mp4         the web version: H.264, 1280x720, a few MB
//   public/video/admin-howto.vtt         captions (WebVTT), written from the same narration and timing as the captions burned into the video
//   public/video/admin-howto-poster.jpg  the still shown before anyone presses Play (the page uses preload="none", so nothing else loads first)
// and content/admin-howto-transcript.json: each chapter's title, where it starts in the video (seconds) and its words.
//
// WHY A TRANSCRIPT ON THE PAGE AS WELL AS CAPTIONS: some staff read faster than they watch, some are on a slow connection and should not
// have to download a video to learn one step, and a screen reader user gets everything the narration says (WCAG 2.2 AA, 1.2.x).
//
// WHY THE FILES ARE IN public/ AND NOT S3: together they are small (see the size note in the pull request), they are the same for every
// visitor, and they change only when the video is rebuilt. If the video ever grows past about 15 MB, move it to S3 behind CloudFront.
// =====================================================================================================
const fs = require('node:fs');
const path = require('node:path');

const VIDEO = {
  src: '/video/admin-howto.mp4',
  captions: '/video/admin-howto.vtt',
  poster: '/video/admin-howto-poster.jpg',
};

const TRANSCRIPT_FILE = path.join(__dirname, '..', '..', 'content', 'admin-howto-transcript.json');

/** The transcript, by chapter: [{ title, start, text }]. Read once; the file only changes when the video is rebuilt (and the app redeployed). */
let cached = null;
function transcript() {
  if (!cached) {
    const rows = JSON.parse(fs.readFileSync(TRANSCRIPT_FILE, 'utf8'));
    // Keep only the fields the page uses, with the types it expects, so a hand-edited file cannot break the page.
    cached = rows.filter((r) => r && typeof r.title === 'string' && typeof r.text === 'string')
      .map((r) => ({ title: r.title, text: r.text, start: Number.isFinite(r.start) && r.start >= 0 ? r.start : 0 }));
  }
  return cached;
}

/** 75.3 -> "1:15", for the chapter list. */
function clock(seconds) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

module.exports = { VIDEO, transcript, clock };
